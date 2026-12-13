export type BudgetTier = "active_spend" | "workaround" | "none";

export type IntentType =
  "seeking_alternative" | "venting" | "comparing" | "workaround_request" | "other";

export interface LeadRankInput {
  painScore: number; // 1..5
  budgetTier: BudgetTier;
  intentType: IntentType;
  ageDays: number;
  isReplyFriendlyThread: boolean;
  hasPublicAuthorLink: boolean;
  isLockedOrArchivedThread?: boolean;
}

export interface LeadRankBreakdown {
  pain: number; // 0..40
  budgetAndIntent: number; // 0..30
  freshness: number; // 0..20
  reachability: number; // -6..+10
  rawTotal: number;
  score: number; // clamped 0..100
}

export function scorePainSeverity(painScore: number): number {
  const rounded = Math.round(painScore);
  if (rounded >= 5) return 40;
  if (rounded === 4) return 30;
  if (rounded === 3) return 15;
  return 0;
}

export function scoreBudgetAndIntent(budgetTier: BudgetTier, intentType: IntentType): number {
  const budgetPoints = budgetTier === "active_spend" ? 20 : budgetTier === "workaround" ? 12 : 0;

  const intentPoints = intentType === "seeking_alternative" ? 10 : intentType === "venting" ? 3 : 0;

  return Math.min(30, budgetPoints + intentPoints);
}

export function scoreFreshness(ageDays: number): number {
  if (!Number.isFinite(ageDays) || ageDays < 0) {
    return 20;
  }
  if (ageDays <= 7) return 20;
  if (ageDays <= 30) return 14;
  if (ageDays <= 60) return 8;
  if (ageDays <= 90) return 4;
  return 0;
}

export function scoreReachability(params: {
  isReplyFriendlyThread: boolean;
  hasPublicAuthorLink: boolean;
  isLockedOrArchivedThread?: boolean;
}): number {
  const threadScore = params.isLockedOrArchivedThread ? -6 : params.isReplyFriendlyThread ? 6 : 0;
  const authorScore = params.hasPublicAuthorLink ? 4 : 0;
  return Math.max(-6, Math.min(10, threadScore + authorScore));
}

export function calculateLeadRank(input: LeadRankInput): LeadRankBreakdown {
  const pain = scorePainSeverity(input.painScore);
  const budgetAndIntent = scoreBudgetAndIntent(input.budgetTier, input.intentType);
  const freshness = scoreFreshness(input.ageDays);
  const reachability = scoreReachability({
    isReplyFriendlyThread: input.isReplyFriendlyThread,
    hasPublicAuthorLink: input.hasPublicAuthorLink,
    isLockedOrArchivedThread: input.isLockedOrArchivedThread,
  });

  const rawTotal = pain + budgetAndIntent + freshness + reachability;
  const score = Math.max(0, Math.min(100, rawTotal));

  return {
    pain,
    budgetAndIntent,
    freshness,
    reachability,
    rawTotal,
    score,
  };
}
