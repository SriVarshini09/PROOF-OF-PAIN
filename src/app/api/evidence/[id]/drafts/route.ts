import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { evidenceItems, getDb, outreachDrafts, products, scans } from "@/db";
import { resolveActiveWorkspace } from "@/lib/auth";
import {
  generateDraftsForEvidence,
  hasAllowedPublicAuthorLink,
} from "@/lib/pipeline/outreachDrafts";
import { regenerateDraftRequestSchema, uuidParamSchema } from "@/lib/validation/scanSchemas";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const parsedId = uuidParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Invalid evidence item ID" }, { status: 400 });
  }

  let rawBody: unknown = {};
  const contentLength = request.headers.get("content-length");
  if (contentLength !== "0") {
    try {
      const text = await request.text();
      if (text.trim().length > 0) {
        rawBody = JSON.parse(text);
      }
    } catch {
      return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
    }
  }

  const parsedBody = regenerateDraftRequestSchema.safeParse(rawBody);
  if (!parsedBody.success) {
    return NextResponse.json(
      {
        error: "Validation failed",
        issues: parsedBody.error.issues.map((i) => ({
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

  const [evidenceRow] = await db
    .select()
    .from(evidenceItems)
    .where(eq(evidenceItems.id, parsedId.data))
    .limit(1);

  if (!evidenceRow) {
    return NextResponse.json({ error: "Evidence item not found" }, { status: 404 });
  }

  const [scanRow] = await db.select().from(scans).where(eq(scans.id, evidenceRow.scanId)).limit(1);

  const [productRow] = scanRow
    ? await db.select().from(products).where(eq(products.id, scanRow.productId)).limit(1)
    : [];

  if (!productRow || productRow.workspaceId !== workspaceCtx.workspace.id) {
    return NextResponse.json(
      { error: "Not authorized to generate drafts for this evidence item" },
      { status: 403 }
    );
  }

  if (
    parsedBody.data.mode === "direct_note" &&
    !hasAllowedPublicAuthorLink(evidenceRow.authorPublicLink)
  ) {
    return NextResponse.json(
      {
        error: "Warm Direct Note is only available when the author has a public bio/website link.",
      },
      { status: 400 }
    );
  }

  const generated = await generateDraftsForEvidence(evidenceRow, {
    productName: productRow?.name ?? "Your Product",
    icp: productRow?.inferredIcpJson ?? null,
    tone: parsedBody.data.tone ?? productRow?.inferredIcpJson?.outreachTone ?? "helpful_direct",
    modes: parsedBody.data.mode ? [parsedBody.data.mode] : undefined,
  });

  for (const draft of generated) {
    await db
      .delete(outreachDrafts)
      .where(
        and(eq(outreachDrafts.evidenceItemId, evidenceRow.id), eq(outreachDrafts.mode, draft.mode))
      );
  }

  if (generated.length > 0) {
    await db.insert(outreachDrafts).values(generated);
  }

  const allDrafts = await db
    .select()
    .from(outreachDrafts)
    .where(eq(outreachDrafts.evidenceItemId, evidenceRow.id));

  return NextResponse.json({ drafts: allDrafts }, { status: 200 });
}
