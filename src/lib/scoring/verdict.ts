import type { BudgetTier } from "./leadRank";

export type VerdictCode = "go" | "go_hobby_risk" | "maybe" | "rethink" | "partial_scan";

export type CoreSourceName = "exa" | "fallback" | "hacker_news" | "github" | "stack_exchange";

export type SourceHealthStatus = "ok" | "degraded" | "failed" | "skipped";

export interface SourceHealthMap {
  exa: SourceHealthStatus;
  fallback?: SourceHealthStatus;
  hacker_news: SourceHealthStatus;
  github: SourceHealthStatus;
  stack_exchange: SourceHealthStatus;
}

export interface VerdictEvidenceSample {
  painScore: number;
  budgetTier: BudgetTier;
  ageDays: number;
}

export interface VerdictInput {
  evidence: VerdictEvidenceSample[];
  sourceHealth: SourceHealthMap;
}

export interface VerdictResult {
  verdict: VerdictCode;
  label: string;
  isPartial: boolean;
  allowFreeRetry: boolean;
  strongCount: number;
  fundedCount: number;
  failedOrSkippedSources: string[];
  reason: string;
}

export const STRONG_PAIN_THRESHOLD = 4;
export const MAX_VERDICT_AGE_DAYS = 90;
export const GO_MIN_STRONG_COUNT = 20;
export const GO_MIN_FUNDED_COUNT = 5;
export const MAYBE_MIN_STRONG_COUNT = 5;

function isFailedOrSkipped(status: SourceHealthStatus | undefined): boolean {
  return status === "failed" || status === "skipped";
}

export function computeVerdict(input: VerdictInput): VerdictResult {
  const strongMatches = input.evidence.filter(
    (item) =>
      item.painScore >= STRONG_PAIN_THRESHOLD &&
      Number.isFinite(item.ageDays) &&
      item.ageDays <= MAX_VERDICT_AGE_DAYS
  );

  const strongCount = strongMatches.length;
  const fundedCount = strongMatches.filter((item) => item.budgetTier !== "none").length;

  const coreEntries: Array<[string, SourceHealthStatus]> = [
    ["exa", input.sourceHealth.exa],
    ["hacker_news", input.sourceHealth.hacker_news],
    ["github", input.sourceHealth.github],
    ["stack_exchange", input.sourceHealth.stack_exchange],
  ];

  const failedOrSkippedCore = coreEntries
    .filter(([, status]) => isFailedOrSkipped(status))
    .map(([name]) => name);

  const exaAndFallbackBothFailed =
    isFailedOrSkipped(input.sourceHealth.exa) && isFailedOrSkipped(input.sourceHealth.fallback);

  const failedOrSkippedSources = [...failedOrSkippedCore];
  if (input.sourceHealth.fallback && isFailedOrSkipped(input.sourceHealth.fallback)) {
    failedOrSkippedSources.push("fallback");
  }

  if (
    (failedOrSkippedCore.length >= 2 || exaAndFallbackBothFailed) &&
    strongCount < GO_MIN_STRONG_COUNT
  ) {
    return {
      verdict: "partial_scan",
      label: "Partial Scan",
      isPartial: true,
      allowFreeRetry: true,
      strongCount,
      fundedCount,
      failedOrSkippedSources,
      reason: exaAndFallbackBothFailed
        ? "Primary Exa search and fallback search both failed/skipped with fewer than 20 strong matches."
        : `${failedOrSkippedCore.length} core fetchers failed or were skipped with fewer than 20 strong matches.`,
    };
  }

  if (strongCount >= GO_MIN_STRONG_COUNT && fundedCount >= GO_MIN_FUNDED_COUNT) {
    return {
      verdict: "go",
      label: "Go",
      isPartial: false,
      allowFreeRetry: false,
      strongCount,
      fundedCount,
      failedOrSkippedSources,
      reason: `Found ${strongCount} strong matches (${fundedCount} with verifiable budget proof) within the last 90 days.`,
    };
  }

  if (strongCount >= GO_MIN_STRONG_COUNT && fundedCount < GO_MIN_FUNDED_COUNT) {
    return {
      verdict: "go_hobby_risk",
      label: "Go (Hobby-Risk Warning)",
      isPartial: false,
      allowFreeRetry: false,
      strongCount,
      fundedCount,
      failedOrSkippedSources,
      reason: `Found ${strongCount} strong matches, but only ${fundedCount} show verifiable budget proof (high venting / low willingness to pay risk).`,
    };
  }

  if (strongCount >= MAYBE_MIN_STRONG_COUNT) {
    return {
      verdict: "maybe",
      label: "Maybe",
      isPartial: false,
      allowFreeRetry: false,
      strongCount,
      fundedCount,
      failedOrSkippedSources,
      reason: `Found ${strongCount} strong matches (between 5 and 19); refine positioning or narrow ICP before committing.`,
    };
  }

  return {
    verdict: "rethink",
    label: "Rethink",
    isPartial: false,
    allowFreeRetry: false,
    strongCount,
    fundedCount,
    failedOrSkippedSources,
    reason: `Found only ${strongCount} strong matches across healthy sources within the last 90 days.`,
  };
}
