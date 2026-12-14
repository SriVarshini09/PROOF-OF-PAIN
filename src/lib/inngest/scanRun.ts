import { eq } from "drizzle-orm";
import {
  competitors,
  evidenceItems,
  getDb,
  problemStatements,
  products,
  scans,
  type NewEvidenceItem,
} from "@/db";
import { fetchAllSources } from "@/lib/connectors";
import { computeAgeDays } from "@/lib/compliance/quoteVerifier";
import {
  DEFAULT_BATCH_SIZE,
  chunkCandidates,
  runPrefilterPipeline,
  runProgressiveBatchScoring,
  type VerifiedEvidenceRecord,
} from "@/lib/pipeline";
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

      const [problemRows, competitorRows] = await Promise.all([
        db.select().from(problemStatements).where(eq(problemStatements.scanId, scanRow.id)),
        db.select().from(competitors).where(eq(competitors.productId, productRow.id)),
      ]);

      await db.update(scans).set({ status: "running" }).where(eq(scans.id, scanRow.id));

      return {
        scanId: scanRow.id,
        productId: productRow.id,
        productName: productRow.name,
        icp: productRow.inferredIcpJson,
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

    // Step D: Deterministic verdict + update scans row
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
          status: verdictResult.isPartial ? "partial" : "completed",
          isPartial: verdictResult.isPartial,
          verdict: verdictResult.verdict,
          strongCount: verdictResult.strongCount,
          fundedCount: verdictResult.fundedCount,
          costCents: totalCostCents,
          completedAt: now,
        })
        .where(eq(scans.id, context.scanId));

      return verdictResult;
    });

    return {
      scanId: context.scanId,
      prefilterStats: prefiltered.stats,
      batch1Verified: batch1Summary.verifiedCount,
      remainingVerified: remainingSummary.verifiedCount,
      verdict: finalVerdict,
    };
  }
);
