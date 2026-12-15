import { createAnthropic } from "@ai-sdk/anthropic";
import { generateObject } from "ai";
import { z } from "zod";
import type { InferredIcp } from "@/db/schema";
import { verifyEvidenceGate } from "@/lib/compliance/quoteVerifier";
import { calculateCalibratedLeadRank, type CalibrationModel } from "@/lib/scoring/calibratedRank";
import { type BudgetTier, type IntentType, type LeadRankBreakdown } from "@/lib/scoring/leadRank";
import { getEnv } from "@/lib/env";
import type { PrefilteredCandidate } from "./prefilter";

export const HAIKU_MODEL_ID = "claude-haiku-4-5-20251001";
export const DEFAULT_BATCH_SIZE = 20;

export const batchScoredItemSchema = z.object({
  candidateIndex: z.number().int().min(0),
  problemStatementId: z.string().nullable().optional(),
  verifiedQuote: z.string().min(1),
  painScore: z.number().int().min(1).max(5),
  budgetTier: z.enum(["active_spend", "workaround", "none"]),
  budgetQuote: z.string().nullable().optional(),
  intentType: z.enum([
    "seeking_alternative",
    "venting",
    "comparing",
    "workaround_request",
    "other",
  ]),
  isSelfPromo: z.boolean(),
});

export const batchScoreResponseSchema = z.object({
  items: z.array(batchScoredItemSchema),
});

export type BatchScoredItem = z.infer<typeof batchScoredItemSchema>;

export interface VerifiedEvidenceRecord {
  candidate: PrefilteredCandidate;
  problemStatementId: string | null;
  verifiedQuote: string;
  painScore: number;
  budgetTier: BudgetTier;
  budgetQuote: string | null;
  intentType: IntentType;
  leadRank: number;
  leadRankBreakdown: LeadRankBreakdown;
}

export interface BatchVerificationStats {
  batchIndex: number;
  candidatesInBatch: number;
  scoredCount: number;
  verifiedCount: number;
  droppedCount: number;
  dropReasons: Record<string, number>;
}

export interface ProgressiveScoringContext {
  productName: string;
  icp?: InferredIcp | null;
  problemStatements: Array<{ id: string; statement: string }>;
  calibrationModel?: CalibrationModel | null;
  now?: Date;
}

export type BatchScorerFn = (
  batch: PrefilteredCandidate[],
  context: ProgressiveScoringContext,
  batchIndex: number
) => Promise<BatchScoredItem[]>;

export interface ProgressiveScoringOptions {
  batchSize?: number;
  anthropicApiKey?: string;
  scorer?: BatchScorerFn;
  onBatchVerified?: (
    items: VerifiedEvidenceRecord[],
    stats: BatchVerificationStats
  ) => Promise<void> | void;
}

export interface ProgressiveScoringResult {
  verified: VerifiedEvidenceRecord[];
  batchStats: BatchVerificationStats[];
  estimatedCostCents: number;
}

export function chunkCandidates<T>(items: T[], batchSize = DEFAULT_BATCH_SIZE): T[][] {
  if (items.length === 0) {
    return [];
  }
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += batchSize) {
    chunks.push(items.slice(i, i + batchSize));
  }
  return chunks;
}

function buildScoringPrompt(
  batch: PrefilteredCandidate[],
  context: ProgressiveScoringContext
): string {
  const problemsList = context.problemStatements
    .map((p) => `- [${p.id}] ${p.statement}`)
    .join("\n");

  const candidatesBlock = batch
    .map(
      (c, idx) =>
        `[${idx}] source=${c.source} | url=${c.canonicalUrl} | published=${c.publishedAt}\nTITLE: ${c.titleClean}\nEXCERPT: ${c.excerptClean.slice(0, 1400)}`
    )
    .join("\n---\n");

  return [
    `You are scoring public buyer discussions for "${context.productName}" (ICP: ${context.icp?.targetRole ?? "B2B buyers"}).`,
    "Problem statements:",
    problemsList || "- General product demand",
    "",
    "STRICT RULES:",
    "1. For each relevant candidate, copy `verifiedQuote` VERBATIM (exact substring) from EXCERPT. Never paraphrase or invent quotes.",
    "2. Score `painScore` 1 (mild/irrelevant) to 5 (acute, urgent operational pain).",
    "3. Classify `budgetTier`: `active_spend` (explicitly paying an incumbent or mentioning $/budget), `workaround` (costly internal scripts/manual labor/engineering time), or `none`.",
    "4. If `budgetTier` is not `none`, copy `budgetQuote` VERBATIM from EXCERPT proving spend or workaround cost; otherwise set `budgetQuote` to null.",
    "5. Set `isSelfPromo: true` if the author is promoting their own product or affiliate link.",
    "",
    "CANDIDATES:",
    candidatesBlock,
  ].join("\n");
}

function heuristicScoreBatch(batch: PrefilteredCandidate[]): BatchScoredItem[] {
  return batch.map((candidate, idx) => {
    const text = candidate.excerptClean;
    const sentences = text
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 16);
    const verifiedQuote = (sentences[0] ?? text.slice(0, 160)).trim();

    const spendMatch = text.match(
      /[^.!?\n]*(?:\$\d+|paying|per month|subscription|budget)[^.!?\n]*/i
    );
    const workaroundMatch = text.match(
      /[^.!?\n]*(?:workaround|manual|script|built our own)[^.!?\n]*/i
    );

    let budgetTier: BudgetTier = "none";
    let budgetQuote: string | null = null;
    if (spendMatch && spendMatch[0].trim().length >= 10) {
      budgetTier = "active_spend";
      budgetQuote = spendMatch[0].trim();
    } else if (workaroundMatch && workaroundMatch[0].trim().length >= 10) {
      budgetTier = "workaround";
      budgetQuote = workaroundMatch[0].trim();
    }

    const seekingAlt = /\b(?:alternative|switching|migrating|replacement)\b/i.test(text);
    const painScore =
      budgetTier === "active_spend" && seekingAlt ? 5 : budgetTier !== "none" || seekingAlt ? 4 : 3;

    return {
      candidateIndex: idx,
      problemStatementId: candidate.problemStatementId,
      verifiedQuote,
      painScore,
      budgetTier,
      budgetQuote,
      intentType: seekingAlt ? "seeking_alternative" : "venting",
      isSelfPromo: false,
    };
  });
}

async function scoreSingleBatchWithHaiku(
  batch: PrefilteredCandidate[],
  context: ProgressiveScoringContext,
  options: ProgressiveScoringOptions
): Promise<BatchScoredItem[]> {
  const apiKey = options.anthropicApiKey ?? getEnv().ANTHROPIC_API_KEY;
  if (!apiKey) {
    return heuristicScoreBatch(batch);
  }

  const anthropic = createAnthropic({ apiKey });
  const { object } = await generateObject({
    model: anthropic(HAIKU_MODEL_ID),
    schema: batchScoreResponseSchema,
    prompt: buildScoringPrompt(batch, context),
    temperature: 0,
  });

  return object.items;
}

export function verifyAndRankBatch(
  batch: PrefilteredCandidate[],
  scoredItems: BatchScoredItem[],
  batchIndex: number,
  now: Date = new Date(),
  calibrationModel?: CalibrationModel | null
): { verified: VerifiedEvidenceRecord[]; stats: BatchVerificationStats } {
  const verified: VerifiedEvidenceRecord[] = [];
  const dropReasons: Record<string, number> = {};
  const seenCandidateIdx = new Set<number>();

  for (const item of scoredItems) {
    const candidate = batch[item.candidateIndex];
    if (!candidate || seenCandidateIdx.has(item.candidateIndex)) {
      continue;
    }
    seenCandidateIdx.add(item.candidateIndex);

    const normalizedBudgetQuote =
      item.budgetTier !== "none" && item.budgetQuote?.trim() ? item.budgetQuote.trim() : null;

    const gate = verifyEvidenceGate({
      excerptClean: candidate.excerptClean,
      verifiedQuote: item.verifiedQuote,
      budgetQuote: normalizedBudgetQuote,
      isSelfPromo: item.isSelfPromo,
      publishedAt: candidate.publishedAt,
      now,
    });

    if (!gate.accepted) {
      for (const reason of gate.reasons) {
        dropReasons[reason] = (dropReasons[reason] ?? 0) + 1;
      }
      continue;
    }

    const ageDays = gate.ageDays ?? candidate.ageDays;
    const breakdown = calculateCalibratedLeadRank(
      {
        source: candidate.source,
        painScore: item.painScore,
        budgetTier: item.budgetTier,
        intentType: item.intentType,
        ageDays,
        isReplyFriendlyThread: candidate.isReplyFriendlyThread,
        hasPublicAuthorLink: Boolean(candidate.authorPublicLink),
        isLockedOrArchivedThread: candidate.isLockedOrArchivedThread,
      },
      calibrationModel
    );

    verified.push({
      candidate,
      problemStatementId: item.problemStatementId ?? candidate.problemStatementId ?? null,
      verifiedQuote: item.verifiedQuote.trim(),
      painScore: item.painScore,
      budgetTier: item.budgetTier,
      budgetQuote: normalizedBudgetQuote,
      intentType: item.intentType,
      leadRank: breakdown.score,
      leadRankBreakdown: breakdown,
    });
  }

  return {
    verified,
    stats: {
      batchIndex,
      candidatesInBatch: batch.length,
      scoredCount: scoredItems.length,
      verifiedCount: verified.length,
      droppedCount: Math.max(0, scoredItems.length - verified.length),
      dropReasons,
    },
  };
}

/**
 * Progressive Batch-1-first scoring:
 * - Batch 1 runs first, verifies verbatim quotes, and invokes onBatchVerified immediately
 *   so Postgres writes trigger Supabase Realtime streaming to the UI in ~12-15s.
 * - Batches 2..N run in parallel, verifying and streaming each batch as it completes.
 */
export async function runProgressiveBatchScoring(
  candidates: PrefilteredCandidate[],
  context: ProgressiveScoringContext,
  options: ProgressiveScoringOptions = {}
): Promise<ProgressiveScoringResult> {
  const batchSize = options.batchSize ?? DEFAULT_BATCH_SIZE;
  const now = context.now ?? new Date();
  const batches = chunkCandidates(candidates, batchSize);

  if (batches.length === 0) {
    return { verified: [], batchStats: [], estimatedCostCents: 0 };
  }

  const scoreBatch = async (
    batch: PrefilteredCandidate[],
    batchIndex: number
  ): Promise<{ verified: VerifiedEvidenceRecord[]; stats: BatchVerificationStats }> => {
    const scored = options.scorer
      ? await options.scorer(batch, context, batchIndex)
      : await scoreSingleBatchWithHaiku(batch, context, options);
    const result = verifyAndRankBatch(batch, scored, batchIndex, now, context.calibrationModel);
    const knownProblems = new Set(context.problemStatements.map((problem) => problem.id));
    for (const item of result.verified) {
      if (item.problemStatementId && !knownProblems.has(item.problemStatementId)) {
        item.problemStatementId = null;
      }
    }
    if (options.onBatchVerified) {
      await options.onBatchVerified(result.verified, result.stats);
    }
    return result;
  };

  const allVerified: VerifiedEvidenceRecord[] = [];
  const allStats: BatchVerificationStats[] = [];

  // Batch 1 runs first to warm prompt cache & stream initial cards immediately
  const firstResult = await scoreBatch(batches[0]!, 0);
  allVerified.push(...firstResult.verified);
  allStats.push(firstResult.stats);

  // Batches 2..N run in parallel
  if (batches.length > 1) {
    const remainingResults = await Promise.allSettled(
      batches.slice(1).map((batch, idx) => scoreBatch(batch, idx + 1))
    );

    for (const res of remainingResults) {
      if (res.status === "rejected") throw res.reason;
      allVerified.push(...res.value.verified);
      allStats.push(res.value.stats);
    }
  }

  // Approximate ~0.75 cents per Haiku batch of 20 candidates
  const estimatedCostCents = Math.max(1, Math.ceil(batches.length * 0.75));

  return {
    verified: allVerified,
    batchStats: allStats,
    estimatedCostCents,
  };
}
