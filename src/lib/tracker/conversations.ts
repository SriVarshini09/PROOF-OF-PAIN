export const FOLLOW_UP_DAYS = 4;
export const WEEKLY_CONVERSATION_GOAL = 10;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export type ConversationStatus = "new" | "sent" | "replied" | "call_booked" | "paid" | "not_a_fit";

export const WINNING_STATUSES: ReadonlySet<ConversationStatus> = new Set([
  "replied",
  "call_booked",
  "paid",
]);

const STATUS_WEIGHT: Record<ConversationStatus, number> = {
  new: 0,
  sent: 0,
  replied: 1,
  call_booked: 2,
  paid: 3,
  not_a_fit: 0,
};

export interface FollowUpScheduleInput {
  nextStatus: ConversationStatus;
  previousStatus?: ConversationStatus | null;
  existingLastContactedAt?: Date | null;
  existingFollowUpDueAt?: Date | null;
  explicitLastContactedAt?: Date | null;
  explicitFollowUpDueAt?: Date | null;
  now?: Date;
}

export interface FollowUpScheduleOutput {
  lastContactedAt: Date | null;
  followUpDueAt: Date | null;
}

/**
 * Computes lastContactedAt and the automatic 4-day followUpDueAt schedule
 * whenever a conversation is marked `sent`.
 */
export function computeFollowUpSchedule(input: FollowUpScheduleInput): FollowUpScheduleOutput {
  const now = input.now ?? new Date();
  let lastContactedAt =
    input.explicitLastContactedAt !== undefined
      ? input.explicitLastContactedAt
      : (input.existingLastContactedAt ?? null);
  let followUpDueAt =
    input.explicitFollowUpDueAt !== undefined
      ? input.explicitFollowUpDueAt
      : (input.existingFollowUpDueAt ?? null);

  if (input.nextStatus === "sent") {
    const justMarkedSent = input.previousStatus !== "sent";
    if (!lastContactedAt || (justMarkedSent && input.explicitLastContactedAt === undefined)) {
      lastContactedAt = now;
    }
    if (input.explicitFollowUpDueAt === undefined && (justMarkedSent || !followUpDueAt)) {
      followUpDueAt = new Date(lastContactedAt.getTime() + FOLLOW_UP_DAYS * MS_PER_DAY);
    }
  } else if (input.nextStatus !== "new") {
    // Replied, call_booked, paid, or not_a_fit: clear pending follow-up nudge unless explicitly set
    if (input.explicitFollowUpDueAt === undefined) {
      followUpDueAt = null;
    }
    if (!lastContactedAt && input.explicitLastContactedAt === undefined) {
      lastContactedAt = now;
    }
  }

  return { lastContactedAt, followUpDueAt };
}

export interface WeeklyGoalProgress {
  weeklyGoal: number;
  completedThisWeek: number;
  percentComplete: number;
  overdueFollowUps: number;
  dueSoonFollowUps: number;
}

export function computeWeeklyGoalProgress(
  items: ReadonlyArray<{
    status: ConversationStatus;
    lastContactedAt: Date | string | null;
    followUpDueAt: Date | string | null;
  }>,
  now: Date = new Date()
): WeeklyGoalProgress {
  const weekAgoMs = now.getTime() - 7 * MS_PER_DAY;
  const nowMs = now.getTime();
  const soonMs = nowMs + 2 * MS_PER_DAY;

  let completedThisWeek = 0;
  let overdueFollowUps = 0;
  let dueSoonFollowUps = 0;

  for (const item of items) {
    if (item.status !== "new" && item.lastContactedAt) {
      const ts = new Date(item.lastContactedAt).getTime();
      if (!Number.isNaN(ts) && ts >= weekAgoMs) {
        completedThisWeek += 1;
      }
    }
    if (item.status === "sent" && item.followUpDueAt) {
      const dueMs = new Date(item.followUpDueAt).getTime();
      if (!Number.isNaN(dueMs)) {
        if (dueMs <= nowMs) {
          overdueFollowUps += 1;
        } else if (dueMs <= soonMs) {
          dueSoonFollowUps += 1;
        }
      }
    }
  }

  return {
    weeklyGoal: WEEKLY_CONVERSATION_GOAL,
    completedThisWeek,
    percentComplete: Math.min(
      100,
      Math.round((completedThisWeek / WEEKLY_CONVERSATION_GOAL) * 100)
    ),
    overdueFollowUps,
    dueSoonFollowUps,
  };
}

export interface WinningConversationRow {
  conversationId: string;
  status: ConversationStatus;
  problemStatementId: string | null;
  problemStatement: string | null;
  searchPhrases: string[];
  verifiedQuote: string;
}

export interface WinningProblemSummary {
  problemStatementId: string | null;
  statement: string;
  searchPhrases: string[];
  repliedCount: number;
  callBookedCount: number;
  paidCount: number;
  totalWins: number;
  conversionScore: number;
}

export interface WhatWorkedSummary {
  totalWinningConversations: number;
  topProblemStatements: WinningProblemSummary[];
  topSearchPhrases: string[];
  suggestedDescription: string;
}

export function aggregateWhatWorked(rows: readonly WinningConversationRow[]): WhatWorkedSummary {
  const winners = rows.filter((row) => WINNING_STATUSES.has(row.status));
  if (winners.length === 0) {
    return {
      totalWinningConversations: 0,
      topProblemStatements: [],
      topSearchPhrases: [],
      suggestedDescription: "",
    };
  }

  const byProblem = new Map<string, WinningProblemSummary>();
  const phraseScores = new Map<string, number>();

  for (const row of winners) {
    const weight = STATUS_WEIGHT[row.status];
    const statement = row.problemStatement?.trim() || row.verifiedQuote.slice(0, 140);
    const key = row.problemStatementId ?? `quote:${statement.toLowerCase()}`;
    const existing = byProblem.get(key);

    if (existing) {
      if (row.status === "replied") existing.repliedCount += 1;
      if (row.status === "call_booked") existing.callBookedCount += 1;
      if (row.status === "paid") existing.paidCount += 1;
      existing.totalWins += 1;
      existing.conversionScore += weight;
      for (const phrase of row.searchPhrases) {
        if (!existing.searchPhrases.includes(phrase)) {
          existing.searchPhrases.push(phrase);
        }
      }
    } else {
      byProblem.set(key, {
        problemStatementId: row.problemStatementId,
        statement,
        searchPhrases: [...row.searchPhrases],
        repliedCount: row.status === "replied" ? 1 : 0,
        callBookedCount: row.status === "call_booked" ? 1 : 0,
        paidCount: row.status === "paid" ? 1 : 0,
        totalWins: 1,
        conversionScore: weight,
      });
    }

    for (const phrase of row.searchPhrases) {
      const clean = phrase.trim();
      if (clean) {
        phraseScores.set(clean, (phraseScores.get(clean) ?? 0) + weight);
      }
    }
  }

  const topProblemStatements = Array.from(byProblem.values())
    .sort((a, b) => b.conversionScore - a.conversionScore || b.totalWins - a.totalWins)
    .slice(0, 5);

  const topSearchPhrases = Array.from(phraseScores.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([phrase]) => phrase);

  const lines = [
    "Winning buyer problems from previous conversations:",
    ...topProblemStatements.map((p, i) => `${i + 1}. ${p.statement}`),
  ];
  if (topSearchPhrases.length > 0) {
    lines.push("", `High-converting buyer search phrases: ${topSearchPhrases.join(", ")}`);
  }

  return {
    totalWinningConversations: winners.length,
    topProblemStatements,
    topSearchPhrases,
    suggestedDescription: lines.join("\n"),
  };
}
