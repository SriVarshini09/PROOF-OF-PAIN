import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { dossiers, getDb, products, scans, workspaces } from "@/db";
import { resolveActiveWorkspace } from "@/lib/auth";
import { getPlanEntitlements } from "@/lib/billing";
import { generateDossierSlug } from "@/lib/dossiers";
import { uuidParamSchema } from "@/lib/validation/scanSchemas";

const createDossierBodySchema = z
  .object({
    isPublic: z.boolean().optional(),
    includeTrackerStats: z.boolean().optional(),
  })
  .optional();

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const parsedId = uuidParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Invalid scan ID" }, { status: 400 });
  }

  let body: { isPublic?: boolean; includeTrackerStats?: boolean } = {};
  try {
    const raw = await request.json();
    const parsed = createDossierBodySchema.safeParse(raw);
    if (parsed.success && parsed.data) {
      body = parsed.data;
    }
  } catch {
    // Empty body is valid
  }

  const db = getDb();
  const workspaceCtx = await resolveActiveWorkspace(request, db);
  if (!workspaceCtx.workspace) {
    return NextResponse.json({ error: "Workspace session required" }, { status: 401 });
  }

  const [scanRow] = await db.select().from(scans).where(eq(scans.id, parsedId.data)).limit(1);
  if (!scanRow) {
    return NextResponse.json({ error: "Scan not found" }, { status: 404 });
  }

  const [productRow] = await db
    .select()
    .from(products)
    .where(eq(products.id, scanRow.productId))
    .limit(1);
  if (!productRow) {
    return NextResponse.json({ error: "Product not found for scan" }, { status: 404 });
  }
  if (productRow.workspaceId !== workspaceCtx.workspace.id) {
    return NextResponse.json(
      { error: "Not authorized to publish a dossier for this scan" },
      { status: 403 }
    );
  }

  const [workspaceRow] = await db
    .select({ planTier: workspaces.planTier })
    .from(workspaces)
    .where(eq(workspaces.id, productRow.workspaceId))
    .limit(1);

  const planTier = workspaceRow?.planTier ?? "free";
  const entitlements = getPlanEntitlements(planTier);

  if (body.isPublic && !entitlements.canShareDossier) {
    return NextResponse.json(
      {
        error: "Public shareable Validation Dossiers require Validation Pack ($29) or higher.",
        requiresUpgrade: true,
      },
      { status: 402 }
    );
  }

  const [existing] = await db
    .select()
    .from(dossiers)
    .where(eq(dossiers.scanId, scanRow.id))
    .limit(1);

  if (existing) {
    return NextResponse.json({
      dossier: existing,
      url: `/dossier/${existing.slug}`,
      pdfUrl: `/api/dossiers/${existing.slug}/pdf`,
    });
  }

  const slug = generateDossierSlug(productRow.name);
  const [created] = await db
    .insert(dossiers)
    .values({
      scanId: scanRow.id,
      slug,
      isPublic: entitlements.canShareDossier ? (body.isPublic ?? true) : false,
      includeTrackerStats: body.includeTrackerStats ?? false,
      viewsCount: 0,
    })
    .returning();

  return NextResponse.json(
    {
      dossier: created,
      url: `/dossier/${created!.slug}`,
      pdfUrl: `/api/dossiers/${created!.slug}/pdf`,
    },
    { status: 201 }
  );
}
