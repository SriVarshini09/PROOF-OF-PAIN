import type { Verdict } from "@/lib/db/types";

export type { Verdict };

export const VERDICT_CONFIG = {
  minPainScore: 4,
  maxAgeDays: 365,
  goThreshold: 20,
  maybeThreshold: 5,
} as const;

export interface VerdictCandidateResult {
  is_match: boolean;
  pain_score: number | null;
  posted_at: string | null;
}

export interface VerdictSummary {
  verdict: Verdict;
  strongCount: number;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function isStrongResult(
  result: VerdictCandidateResult,
  now: Date = new Date()
): boolean {
  if (result.is_match !== true) {
    return false;
  }

  if (
    typeof result.pain_score !== "number" ||
    !Number.isInteger(result.pain_score) ||
    result.pain_score < VERDICT_CONFIG.minPainScore ||
    result.pain_score > 5
  ) {
    return false;
  }

  if (typeof result.posted_at !== "string" || result.posted_at.trim() === "") {
    return false;
  }

  const postedMs = Date.parse(result.posted_at);
  const nowMs = now.getTime();
  if (Number.isNaN(postedMs) || Number.isNaN(nowMs)) {
    return false;
  }

  const cutoffMs = nowMs - VERDICT_CONFIG.maxAgeDays * MS_PER_DAY;
  return postedMs >= cutoffMs;
}

export function computeVerdict(
  results: ReadonlyArray<VerdictCandidateResult>,
  now: Date = new Date()
): VerdictSummary {
  let strongCount = 0;
  for (const result of results) {
    if (isStrongResult(result, now)) {
      strongCount += 1;
    }
  }

  if (strongCount >= VERDICT_CONFIG.goThreshold) {
    return { verdict: "go", strongCount };
  }
  if (strongCount >= VERDICT_CONFIG.maybeThreshold) {
    return { verdict: "maybe", strongCount };
  }
  return { verdict: "rethink", strongCount };
}
