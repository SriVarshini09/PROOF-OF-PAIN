import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq, inArray } from "drizzle-orm";
import {
  competitors,
  conversations,
  dossiers,
  evidenceItems,
  getDb,
  homepageAudits,
  outreachDrafts,
  painClusters,
  problemStatements,
  products,
  scans,
  workspaces,
  type Conversation,
  type OutreachDraft,
} from "@/db";
import { resolveActiveWorkspace } from "@/lib/auth";
import { getPlanEntitlements, type PlanTier } from "@/lib/billing";
import { computeBudgetProofMatrix } from "@/lib/scoring/matrix";
import { uuidParamSchema } from "@/lib/validation/scanSchemas";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const parsedId = uuidParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Invalid scan ID" }, { status: 400 });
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
  if (!productRow || productRow.workspaceId !== workspaceCtx.workspace.id) {
    return NextResponse.json({ error: "Not authorized to access this scan" }, { status: 403 });
  }

  const [problemRows, evidenceRows, clusterRows, auditRows, dossierRows] = await Promise.all([
    db.select().from(problemStatements).where(eq(problemStatements.scanId, scanRow.id)),
    db
      .select({
        id: evidenceItems.id,
        scanId: evidenceItems.scanId,
        problemStatementId: evidenceItems.problemStatementId,
        source: evidenceItems.source,
        canonicalUrl: evidenceItems.canonicalUrl,
        authorHandle: evidenceItems.authorHandle,
        authorPublicLink: evidenceItems.authorPublicLink,
        publishedAt: evidenceItems.publishedAt,
        excerptClean: evidenceItems.excerptClean,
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
    db.select().from(homepageAudits).where(eq(homepageAudits.scanId, scanRow.id)).limit(1),
    db.select().from(dossiers).where(eq(dossiers.scanId, scanRow.id)).limit(1),
  ]);

  const evidenceIds = evidenceRows.map((item) => item.id);

  const [competitorRows, draftRows, conversationRows, workspaceRows] = await Promise.all([
    db.select().from(competitors).where(eq(competitors.productId, productRow.id)),
    evidenceIds.length > 0
      ? db.select().from(outreachDrafts).where(inArray(outreachDrafts.evidenceItemId, evidenceIds))
      : Promise.resolve([]),
    evidenceIds.length > 0
      ? db
          .select()
          .from(conversations)
          .where(
            and(
              inArray(conversations.evidenceItemId, evidenceIds),
              eq(conversations.workspaceId, workspaceCtx.workspace.id)
            )
          )
      : Promise.resolve([]),
    productRow
      ? db
          .select({
            id: workspaces.id,
            planTier: workspaces.planTier,
            creditsRemaining: workspaces.creditsRemaining,
          })
          .from(workspaces)
          .where(eq(workspaces.id, productRow.workspaceId))
          .limit(1)
      : Promise.resolve([]),
  ]);

  const draftsByEvidence: Record<string, OutreachDraft[]> = {};
  for (const draft of draftRows) {
    const existing = draftsByEvidence[draft.evidenceItemId];
    if (existing) {
      existing.push(draft);
    } else {
      draftsByEvidence[draft.evidenceItemId] = [draft];
    }
  }

  const conversationsByEvidence: Record<string, Conversation> = {};
  for (const conv of conversationRows) {
    conversationsByEvidence[conv.evidenceItemId] = conv;
  }

  const matrix = computeBudgetProofMatrix(evidenceRows);
  const planTier: PlanTier = workspaceRows[0]?.planTier ?? "free";

  return NextResponse.json({
    scan: scanRow,
    product: productRow,
    competitors: competitorRows,
    problemStatements: problemRows,
    evidence: evidenceRows,
    matrix,
    painClusters: clusterRows,
    homepageAudit: auditRows[0] ?? null,
    outreachDrafts: draftsByEvidence,
    conversations: conversationsByEvidence,
    dossier: dossierRows[0] ?? null,
    workspacePlanTier: planTier,
    entitlements: getPlanEntitlements(planTier),
  });
}
