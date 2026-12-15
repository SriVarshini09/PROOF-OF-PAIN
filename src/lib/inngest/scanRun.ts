import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { failScanAttempt } from "@/lib/pipeline/scanAttempt";
import {
  competitors,
  conversations,
  evidenceItems,
  getDb,
  homepageAudits,
  outreachDrafts,
  painClusters,
  problemStatements,
  products,
  scans,
  type NewEvidenceItem,
} from "@/db";
import { fetchAllSources } from "@/lib/connectors";
import { computeAgeDays } from "@/lib/compliance/quoteVerifier";
import {
  DEFAULT_BATCH_SIZE,
  DEFAULT_MAX_DRAFT_LEADS,
  chunkCandidates,
  clusterPainThemes,
  generateOutreachDraftsForScan,
  recordDailySpendCents,
  runHomepageAudit,
  runPrefilterPipeline,
  runProgressiveBatchScoring,
  writeScanCache,
  type VerifiedEvidenceRecord,
} from "@/lib/pipeline";
import { buildCalibrationModel } from "@/lib/scoring/calibratedRank";
import { computeVerdict } from "@/lib/scoring/verdict";
import { inngest, scanRunEventDataSchema } from "@/lib/services/inngest-client";

async function persistVerifiedEvidence(
  scanId: string,
  records: VerifiedEvidenceRecord[]
): Promise<number> {
  if (records.length === 0) {
    return 0;
  }

  const db = getDb();
  const rows: NewEvidenceItem[] = records.map((rec) => ({
    scanId,
    problemStatementId: rec.problemStatementId,
    source: rec.candidate.source,
    canonicalUrl: rec.candidate.canonicalUrl,
    authorHandle: rec.candidate.authorHandle,
    authorPublicLink: rec.candidate.authorPublicLink,
    publishedAt: new Date(rec.candidate.publishedAt),
    excerptClean: rec.candidate.excerptClean,
    verifiedQuote: rec.verifiedQuote,
    painScore: rec.painScore,
    budgetTier: rec.budgetTier,
    budgetQuote: rec.budgetQuote,
    intentType: rec.intentType,
    leadRank: rec.leadRank,
    embedding: rec.candidate.embedding,
  }));

  await db
    .insert(evidenceItems)
    .values(rows)
    .onConflictDoNothing({
      target: [evidenceItems.scanId, evidenceItems.canonicalUrl],
    });

  return rows.length;
}

export const scanRunFunction = inngest.createFunction(
  {
    id: "scan-run-workflow",
    name: "Run Proof of Pain Scan",
    retries: 2,
    onFailure: async ({ event }) => {
      const parsed = scanRunEventDataSchema.safeParse(event.data.event.data);
      if (parsed.success) await failScanAttempt(parsed.data);
    },
    concurrency: {
      limit: 5,
    },
  },
  { event: "scan/run" },
  async ({ event, step }) => {
    const payload = scanRunEventDataSchema.parse(event.data);

    // Load scan context and mark scan running
    const context = await step.run("load-scan-context", async () => {
      const db = getDb();
      const [scanRow] = await db.select().from(scans).where(eq(scans.id, payload.scanId)).limit(1);
      if (!scanRow) {
        throw new Error(`Scan not found: ${payload.scanId}`);
      }

      const [productRow] = await db
        .select()
        .from(products)
        .where(eq(products.id, scanRow.productId))
        .limit(1);
      if (!productRow) {
        throw new Error(`Product not found: ${scanRow.productId}`);
      }

      const [problemRows, competitorRows, outcomeRows] = await Promise.all([
        db.select().from(problemStatements).where(eq(problemStatements.scanId, scanRow.id)),
        db.select().from(competitors).where(eq(competitors.productId, productRow.id)),
        db
          .select({
            source: evidenceItems.source,
            budgetTier: evidenceItems.budgetTier,
            intentType: evidenceItems.intentType,
            status: conversations.status,
          })
          .from(conversations)
          .innerJoin(evidenceItems, eq(conversations.evidenceItemId, evidenceItems.id))
          .where(eq(conversations.workspaceId, productRow.workspaceId)),
      ]);

      const [started] = await db
        .update(scans)
        .set({ status: "running" })
        .where(
          and(
            eq(scans.id, scanRow.id),
            eq(scans.status, "queued"),
            payload.attemptId ? eq(scans.attemptId, payload.attemptId) : isNull(scans.attemptId)
          )
        )
        .returning({ id: scans.id });
      if (!started) return null;

      return {
        scanId: scanRow.id,
        productId: productRow.id,
        workspaceId: productRow.workspaceId,
        productName: productRow.name,
        rawHomepageMd: productRow.rawHomepageMd,
        icp: productRow.inferredIcpJson,
        calibrationModel: buildCalibrationModel(outcomeRows),
        problems: problemRows.map((p) => ({
          id: p.id,
          statement: p.statement,
          searchPhrases: p.searchPhrasesJson ?? [],
        })),
        competitors: competitorRows.map((c) => ({
          name: c.name,
          url: c.url,
          githubRepo: c.githubRepo,
          trackGraveyard: c.trackGraveyard,
        })),
      };
    });

    if (!context) return { skipped: true };

    // Step A: Parallel fault-tolerant source fetchers + persist source_health_json
    const fetched = await step.run("step-a-fetch-sources", async () => {
      const searchPhrases = context.problems.flatMap((p) => p.searchPhrases);
      const result = await fetchAllSources({
        searchPhrases,
        problemStatements: context.problems,
        competitors: context.competitors,
      });

      const db = getDb();
      await db
        .update(scans)
        .set({ sourceHealthJson: result.sourceHealth })
        .where(eq(scans.id, context.scanId));

      return result;
    });

    // Step B: 7-stage zero-cost pre-filter + semantic dedupe (cap 80)
    const prefiltered = await step.run("step-b-prefilter-dedupe", async () => {
      return runPrefilterPipeline(fetched.candidates);
    });

    const batches = chunkCandidates(prefiltered.candidates, DEFAULT_BATCH_SIZE);

    // Step C1: Batch 1 runs first -> verifies -> writes to Postgres immediately for ~12-15s streaming
    const batch1Summary = await step.run("step-c1-score-batch-1", async () => {
      const firstBatch = batches[0];
      if (!firstBatch || firstBatch.length === 0) {
        return { verifiedCount: 0, costCents: 0 };
      }

      const result = await runProgressiveBatchScoring(
        firstBatch,
        {
          productName: context.productName,
          icp: context.icp,
          calibrationModel: context.calibrationModel,
          problemStatements: context.problems.map((p) => ({
            id: p.id,
            statement: p.statement,
          })),
        },
        {
          batchSize: DEFAULT_BATCH_SIZE,
          onBatchVerified: async (items) => {
            await persistVerifiedEvidence(context.scanId, items);
          },
        }
      );

      return {
        verifiedCount: result.verified.length,
        costCents: result.estimatedCostCents,
      };
    });

    // Step C2: Batches 2..4 run in parallel -> verify -> write to Postgres
    const remainingSummary = await step.run("step-c2-score-remaining-batches", async () => {
      const remainingCandidates = batches.slice(1).flat();
      if (remainingCandidates.length === 0) {
        return { verifiedCount: 0, costCents: 0 };
      }

      const result = await runProgressiveBatchScoring(
        remainingCandidates,
        {
          productName: context.productName,
          icp: context.icp,
          calibrationModel: context.calibrationModel,
          problemStatements: context.problems.map((p) => ({
            id: p.id,
            statement: p.statement,
          })),
        },
        {
          batchSize: DEFAULT_BATCH_SIZE,
          onBatchVerified: async (items) => {
            await persistVerifiedEvidence(context.scanId, items);
          },
        }
      );

      return {
        verifiedCount: result.verified.length,
        costCents: result.estimatedCostCents,
      };
    });

    // Step D: Deterministic verdict + persist verdict immediately
    const finalVerdict = await step.run("step-d-compute-verdict", async () => {
      const db = getDb();
      const persistedEvidence = await db
        .select()
        .from(evidenceItems)
        .where(eq(evidenceItems.scanId, context.scanId));

      const now = new Date();
      const verdictResult = computeVerdict({
        evidence: persistedEvidence.map((item) => ({
          painScore: item.painScore,
          budgetTier: item.budgetTier,
          ageDays: computeAgeDays(item.publishedAt, now) ?? 999,
        })),
        sourceHealth: fetched.sourceHealthMap,
      });

      const totalCostCents = batch1Summary.costCents + remainingSummary.costCents;

      await db
        .update(scans)
        .set({
          isPartial: verdictResult.isPartial,
          verdict: verdictResult.verdict,
          strongCount: verdictResult.strongCount,
          fundedCount: verdictResult.fundedCount,
          costCents: totalCostCents,
        })
        .where(eq(scans.id, context.scanId));

      if (totalCostCents > 0) {
        await recordDailySpendCents(totalCostCents, { scanId: context.scanId });
      }

      return verdictResult;
    });

    // Step E: Parallel fault-tolerant synthesis (Pain Clusters, Homepage Audit, Two-Mode Drafts)
    // Failures in any Step E branch are isolated so the Step D verdict is never lost.
    const [clustersOutcome, auditOutcome, draftsOutcome] = await Promise.allSettled([
      step.run("step-e1-pain-clusters", async () => {
        try {
          const db = getDb();
          const persisted = await db
            .select()
            .from(evidenceItems)
            .where(eq(evidenceItems.scanId, context.scanId))
            .orderBy(desc(evidenceItems.leadRank));

          const clusters = await clusterPainThemes(persisted, {
            productName: context.productName,
          });

          await db.delete(painClusters).where(eq(painClusters.scanId, context.scanId));
          if (clusters.length > 0) {
            await db.insert(painClusters).values(
              clusters.map((c) => ({
                scanId: context.scanId,
                label: c.label,
                summary: c.summary,
                evidenceIdsJson: c.evidenceIds,
                fundedRatio: c.fundedRatio,
              }))
            );
          }
          return { ok: true, clusterCount: clusters.length };
        } catch (err) {
          return {
            ok: false,
            clusterCount: 0,
            error: err instanceof Error ? err.message : "Pain clustering failed",
          };
        }
      }),
      step.run("step-e2-homepage-audit", async () => {
        try {
          const db = getDb();
          const persisted = await db
            .select()
            .from(evidenceItems)
            .where(eq(evidenceItems.scanId, context.scanId))
            .orderBy(desc(evidenceItems.leadRank));

          const audit = await runHomepageAudit({
            productName: context.productName,
            rawHomepageMd: context.rawHomepageMd,
            icp: context.icp,
            evidence: persisted,
          });

          if (!audit) {
            return { ok: true, skipped: true };
          }

          await db
            .insert(homepageAudits)
            .values({
              scanId: context.scanId,
              mismatchesJson: audit.mismatches,
              heroRewritesJson: audit.heroRewrites,
              objectionsJson: audit.objections,
            })
            .onConflictDoUpdate({
              target: homepageAudits.scanId,
              set: {
                mismatchesJson: audit.mismatches,
                heroRewritesJson: audit.heroRewrites,
                objectionsJson: audit.objections,
              },
            });

          return {
            ok: true,
            skipped: false,
            mismatchesCount: audit.mismatches.length,
            heroRewritesCount: audit.heroRewrites.length,
            objectionsCount: audit.objections.length,
          };
        } catch (err) {
          return {
            ok: false,
            skipped: false,
            error: err instanceof Error ? err.message : "Homepage audit failed",
          };
        }
      }),
      step.run("step-e3-outreach-drafts", async () => {
        try {
          const db = getDb();
          const topEvidence = await db
            .select()
            .from(evidenceItems)
            .where(eq(evidenceItems.scanId, context.scanId))
            .orderBy(desc(evidenceItems.leadRank))
            .limit(DEFAULT_MAX_DRAFT_LEADS);

          if (topEvidence.length === 0) {
            return { ok: true, draftsCount: 0 };
          }

          const drafts = await generateOutreachDraftsForScan(topEvidence, {
            productName: context.productName,
            icp: context.icp,
            tone: context.icp?.outreachTone,
            maxLeads: DEFAULT_MAX_DRAFT_LEADS,
          });

          const evidenceIds = topEvidence.map((item) => item.id);
          await db
            .delete(outreachDrafts)
            .where(inArray(outreachDrafts.evidenceItemId, evidenceIds));

          if (drafts.length > 0) {
            await db.insert(outreachDrafts).values(drafts);
          }

          return { ok: true, draftsCount: drafts.length };
        } catch (err) {
          return {
            ok: false,
            draftsCount: 0,
            error: err instanceof Error ? err.message : "Outreach draft generation failed",
          };
        }
      }),
    ]);

    // Mark scan terminal (completed or partial) after Step E settles and write 24h cache
    await step.run("step-e-finalize-scan", async () => {
      const db = getDb();
      await db
        .update(scans)
        .set({
          status: finalVerdict.isPartial ? "partial" : "completed",
          completedAt: new Date(),
        })
        .where(eq(scans.id, context.scanId));

      if (!finalVerdict.isPartial && payload.canonicalUrl) {
        await writeScanCache(
          {
            scanId: context.scanId,
            canonicalUrl: payload.canonicalUrl,
            workspaceId: context.workspaceId,
          },
          { db }
        );
      }
    });

    return {
      scanId: context.scanId,
      prefilterStats: prefiltered.stats,
      batch1Verified: batch1Summary.verifiedCount,
      remainingVerified: remainingSummary.verifiedCount,
      verdict: finalVerdict,
      stepE: {
        painClusters:
          clustersOutcome.status === "fulfilled" ? clustersOutcome.value : { ok: false },
        homepageAudit: auditOutcome.status === "fulfilled" ? auditOutcome.value : { ok: false },
        outreachDrafts: draftsOutcome.status === "fulfilled" ? draftsOutcome.value : { ok: false },
      },
    };
  }
);
