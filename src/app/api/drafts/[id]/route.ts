import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { evidenceItems, getDb, outreachDrafts, products, scans } from "@/db";
import { resolveActiveWorkspace } from "@/lib/auth";
import { scrubPii } from "@/lib/compliance/piiScrubber";
import { countWords } from "@/lib/pipeline/outreachDrafts";
import { updateDraftRequestSchema, uuidParamSchema } from "@/lib/validation/scanSchemas";

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const parsedId = uuidParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Invalid draft ID" }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  const parsed = updateDraftRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Validation failed",
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
        })),
      },
      { status: 400 }
    );
  }

  const db = getDb();
  const workspaceCtx = await resolveActiveWorkspace(request, db);
  if (!workspaceCtx.workspace) {
    return NextResponse.json({ error: "Workspace session required" }, { status: 401 });
  }

  const [existing] = await db
    .select()
    .from(outreachDrafts)
    .where(eq(outreachDrafts.id, parsedId.data))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Draft not found" }, { status: 404 });
  }

  const [ownerRow] = await db
    .select({ workspaceId: products.workspaceId })
    .from(evidenceItems)
    .innerJoin(scans, eq(evidenceItems.scanId, scans.id))
    .innerJoin(products, eq(scans.productId, products.id))
    .where(eq(evidenceItems.id, existing.evidenceItemId))
    .limit(1);

  if (!ownerRow || ownerRow.workspaceId !== workspaceCtx.workspace.id) {
    return NextResponse.json({ error: "Not authorized to update this draft" }, { status: 403 });
  }

  const cleanBody = scrubPii(parsed.data.body).cleanText;
  const wordCount = countWords(cleanBody);

  const [updated] = await db
    .update(outreachDrafts)
    .set({
      body: cleanBody,
      wordCount,
      tone: parsed.data.tone ?? existing.tone,
      editedByUser: true,
    })
    .where(eq(outreachDrafts.id, existing.id))
    .returning();

  return NextResponse.json({ draft: updated });
}
