import crypto from "node:crypto";
import { desc, eq, inArray, sql } from "drizzle-orm";
import {
  conversations,
  dossiers,
  evidenceItems,
  painClusters,
  products,
  scans,
  workspaces,
  type Database,
  type Dossier,
  type PainCluster,
  type Product,
  type Scan,
  type Workspace,
} from "@/db";
import { getFlagshipDossierBySlug } from "@/lib/demo/flagshipDossiers";
import { computeBudgetProofMatrix, type BudgetProofMatrixSummary } from "@/lib/scoring/matrix";
import type { BudgetTier, IntentType } from "@/lib/scoring/leadRank";

export interface DossierEvidenceItem {
  id: string;
  source: string;
  canonicalUrl: string;
  authorHandle: string | null;
  publishedAt: Date | string;
  verifiedQuote: string;
  painScore: number;
  budgetTier: BudgetTier;
  budgetQuote: string | null;
  intentType: IntentType;
  leadRank: number;
}

export interface AnonymizedTrackerStats {
  totalTracked: number;
  sent: number;
  replied: number;
  callBooked: number;
  paid: number;
  replyRatePct: number;
  conversionRatePct: number;
}

export interface DossierViewData {
  isExample?: boolean;
  dossier: Dossier;
  scan: Scan;
  product: Product;
  workspacePlanTier: Workspace["planTier"];
  whiteLabel: boolean;
  evidence: DossierEvidenceItem[];
  painClusters: PainCluster[];
  matrix: BudgetProofMatrixSummary;
  trackerStats: AnonymizedTrackerStats | null;
}

export type LoadDossierResult =
  { status: "ok"; data: DossierViewData } | { status: "not_found" } | { status: "forbidden" };

export function generateDossierSlug(productName: string): string {
  const base = productName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);

  const suffix = crypto.randomBytes(3).toString("hex");
  return base ? `${base}-${suffix}` : `dossier-${suffix}`;
}

/**
 * Computes strictly anonymized outreach conversion metrics (zero PII, zero handles, zero notes).
 */
export function computeAnonymizedTrackerStats(
  rows: Array<{ status: string }>
): AnonymizedTrackerStats {
  const totalTracked = rows.length;
  let sent = 0;
  let replied = 0;
  let callBooked = 0;
  let paid = 0;

  for (const row of rows) {
    if (row.status === "sent") sent += 1;
    else if (row.status === "replied") replied += 1;
    else if (row.status === "call_booked") callBooked += 1;
    else if (row.status === "paid") paid += 1;
  }

  const contacted = sent + replied + callBooked + paid;
  const responded = replied + callBooked + paid;

  return {
    totalTracked,
    sent: contacted,
    replied: responded,
    callBooked: callBooked + paid,
    paid,
    replyRatePct: contacted > 0 ? Math.round((responded / contacted) * 100) : 0,
    conversionRatePct: contacted > 0 ? Math.round((paid / contacted) * 100) : 0,
  };
}

export async function loadDossierBySlug(
  db: Database | null,
  slug: string,
  options: { viewerWorkspaceId?: string | null; incrementViews?: boolean } = {}
): Promise<LoadDossierResult> {
  if (!db) {
    const flagship = getFlagshipDossierBySlug(slug);
    return flagship ? { status: "ok", data: flagship } : { status: "not_found" };
  }

  let dossierRow: Dossier | undefined;
  try {
    [dossierRow] = await db.select().from(dossiers).where(eq(dossiers.slug, slug)).limit(1);
  } catch (err) {
    const flagship = getFlagshipDossierBySlug(slug);
    if (flagship) {
      return { status: "ok", data: flagship };
    }
    throw err;
  }

  if (!dossierRow) {
    const flagship = getFlagshipDossierBySlug(slug);
    if (flagship) {
      return { status: "ok", data: flagship };
    }
    return { status: "not_found" };
  }

  const [scanRow] = await db.select().from(scans).where(eq(scans.id, dossierRow.scanId)).limit(1);
  if (!scanRow) {
    return { status: "not_found" };
  }

  const [productRow] = await db
    .select()
    .from(products)
    .where(eq(products.id, scanRow.productId))
    .limit(1);
  if (!productRow) {
    return { status: "not_found" };
  }

  const isOwner = Boolean(
    options.viewerWorkspaceId && options.viewerWorkspaceId === productRow.workspaceId
  );

  if (!dossierRow.isPublic && !isOwner) {
    return { status: "forbidden" };
  }

  const [workspaceRows, evidenceRows, clusterRows] = await Promise.all([
    db
      .select({ planTier: workspaces.planTier })
      .from(workspaces)
      .where(eq(workspaces.id, productRow.workspaceId))
      .limit(1),
    db
      .select({
        id: evidenceItems.id,
        source: evidenceItems.source,
        canonicalUrl: evidenceItems.canonicalUrl,
        authorHandle: evidenceItems.authorHandle,
        publishedAt: evidenceItems.publishedAt,
        verifiedQuote: evidenceItems.verifiedQuote,
        painScore: evidenceItems.painScore,
        budgetTier: evidenceItems.budgetTier,
        budgetQuote: evidenceItems.budgetQuote,
        intentType: evidenceItems.intentType,
        leadRank: evidenceItems.leadRank,
      })
      .from(evidenceItems)
      .where(eq(evidenceItems.scanId, scanRow.id))
      .orderBy(desc(evidenceItems.leadRank)),
    db.select().from(painClusters).where(eq(painClusters.scanId, scanRow.id)),
  ]);

  let trackerStats: AnonymizedTrackerStats | null = null;
  if (dossierRow.includeTrackerStats) {
    const evidenceIds = evidenceRows.map((item) => item.id);
    if (evidenceIds.length > 0) {
      const convRows = await db
        .select({ status: conversations.status })
        .from(conversations)
        .where(inArray(conversations.evidenceItemId, evidenceIds));
      trackerStats = computeAnonymizedTrackerStats(convRows);
    } else {
      trackerStats = computeAnonymizedTrackerStats([]);
    }
  }

  let effectiveDossier = dossierRow;
  if (options.incrementViews && dossierRow.isPublic) {
    try {
      const [bumped] = await db
        .update(dossiers)
        .set({ viewsCount: sql`${dossiers.viewsCount} + 1` })
        .where(eq(dossiers.id, dossierRow.id))
        .returning();
      if (bumped) {
        effectiveDossier = bumped;
      }
    } catch {
      // Non-fatal
    }
  }

  const workspacePlanTier = workspaceRows[0]?.planTier ?? "free";
  const matrix = computeBudgetProofMatrix(evidenceRows);

  return {
    status: "ok",
    data: {
      dossier: effectiveDossier,
      scan: scanRow,
      product: { ...productRow, rawHomepageMd: null, inferredIcpJson: null },
      workspacePlanTier,
      whiteLabel: workspacePlanTier === "agency",
      evidence: workspacePlanTier === "free" ? evidenceRows.slice(0, 5) : evidenceRows,
      painClusters: workspacePlanTier === "free" ? [] : clusterRows,
      matrix,
      trackerStats,
    },
  };
}
