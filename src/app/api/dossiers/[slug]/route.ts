import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { dossiers, getDb, products, scans, workspaces } from "@/db";
import { resolveActiveWorkspace } from "@/lib/auth";
import { getPlanEntitlements } from "@/lib/billing";
import { loadDossierBySlug } from "@/lib/dossiers";

const patchDossierSchema = z
  .object({
    isPublic: z.boolean().optional(),
    includeTrackerStats: z.boolean().optional(),
  })
  .refine((v) => v.isPublic !== undefined || v.includeTrackerStats !== undefined, {
    message: "Provide isPublic or includeTrackerStats",
  });

export async function GET(request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  if (!slug || slug.length > 120) {
    return NextResponse.json({ error: "Invalid dossier slug" }, { status: 400 });
  }

  let db = null;
  let viewerWorkspaceId: string | null = null;
  try {
    db = getDb();
    const viewerCtx = await resolveActiveWorkspace(request, db);
    viewerWorkspaceId = viewerCtx.workspace?.id ?? null;
  } catch {
    db = null;
  }
  const result = await loadDossierBySlug(db, slug, {
    viewerWorkspaceId,
    incrementViews: false,
  });

  if (result.status === "not_found" || result.status === "forbidden") {
    return NextResponse.json({ error: "Dossier not found" }, { status: 404 });
  }

  return NextResponse.json(result.data);
}

export async function PATCH(request: NextRequest, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  if (!slug || slug.length > 120) {
    return NextResponse.json({ error: "Invalid dossier slug" }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = patchDossierSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Validation failed",
        issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
      { status: 400 }
    );
  }

  const db = getDb();
  const [dossierRow] = await db.select().from(dossiers).where(eq(dossiers.slug, slug)).limit(1);
  if (!dossierRow) {
    return NextResponse.json({ error: "Dossier not found" }, { status: 404 });
  }

  const [scanRow] = await db.select().from(scans).where(eq(scans.id, dossierRow.scanId)).limit(1);
  const [productRow] = scanRow
    ? await db.select().from(products).where(eq(products.id, scanRow.productId)).limit(1)
    : [];

  if (!productRow) {
    return NextResponse.json({ error: "Product not found for dossier" }, { status: 404 });
  }

  const viewerCtx = await resolveActiveWorkspace(request, db);
  if (!viewerCtx.workspace) {
    return NextResponse.json({ error: "Workspace session required" }, { status: 401 });
  }
  if (viewerCtx.workspace.id !== productRow.workspaceId) {
    return NextResponse.json({ error: "Not authorized to update this dossier" }, { status: 403 });
  }

  if (parsed.data.isPublic === true) {
    const [workspaceRow] = await db
      .select({ planTier: workspaces.planTier })
      .from(workspaces)
      .where(eq(workspaces.id, productRow.workspaceId))
      .limit(1);
    const entitlements = getPlanEntitlements(workspaceRow?.planTier ?? "free");
    if (!entitlements.canShareDossier) {
      return NextResponse.json(
        {
          error: "Public shareable Validation Dossiers require Validation Pack ($29) or higher.",
          requiresUpgrade: true,
        },
        { status: 402 }
      );
    }
  }

  const [updated] = await db
    .update(dossiers)
    .set({
      ...(parsed.data.isPublic !== undefined ? { isPublic: parsed.data.isPublic } : {}),
      ...(parsed.data.includeTrackerStats !== undefined
        ? { includeTrackerStats: parsed.data.includeTrackerStats }
        : {}),
    })
    .where(eq(dossiers.id, dossierRow.id))
    .returning();

  return NextResponse.json({
    dossier: updated,
    url: `/dossier/${updated!.slug}`,
    pdfUrl: `/api/dossiers/${updated!.slug}/pdf`,
  });
}
