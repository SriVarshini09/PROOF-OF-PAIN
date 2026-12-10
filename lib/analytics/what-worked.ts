import type { NotFitReason, TrackerStatus } from "@/lib/db/types";
import type { Source } from "@/lib/fetchers/types";

export const MIN_SENT_FOR_RATES = 5;

export const SENT_OR_LATER_STATUSES = [
  "sent",
  "replied",
  "call_booked",
  "paid",
] as const;

export const REPLIED_OR_LATER_STATUSES = [
  "replied",
  "call_booked",
  "paid",
] as const;

const ALL_SOURCES: ReadonlyArray<Source> = [
  "hn",
  "github",
  "stackexchange",
  "web",
];

const SENT_STATUS_SET: ReadonlySet<TrackerStatus> = new Set(
  SENT_OR_LATER_STATUSES
);

const REPLIED_STATUS_SET: ReadonlySet<TrackerStatus> = new Set(
  REPLIED_OR_LATER_STATUSES
);

export interface WhatWorkedInput {
  problemStatements: ReadonlyArray<{ id: string; text: string }>;
  results: ReadonlyArray<{
    id: string;
    source: Source;
    problem_statement_id: string | null;
  }>;
  trackerEntries: ReadonlyArray<{
    result_id: string;
    status: TrackerStatus;
    not_fit_reason: NotFitReason | null;
  }>;
}

export interface StatementWhatWorked {
  statementId: string;
  text: string;
  sentCount: number;
  repliedCount: number;
  replyRate: number | null;
}

export interface SourceWhatWorked {
  source: Source;
  sentCount: number;
  repliedCount: number;
  replyRate: number | null;
}

export interface NotFitSummary {
  count: number;
  totalResults: number;
  share: number;
  reasons: Record<NotFitReason, number>;
}

export interface WhatWorkedAnalytics {
  totalSent: number;
  totalReplied: number;
  hasEnoughData: boolean;
  byStatement: StatementWhatWorked[];
  bySource: SourceWhatWorked[];
  notFit: NotFitSummary;
  winningStatementIds: string[];
}

export function computeWhatWorked(input: WhatWorkedInput): WhatWorkedAnalytics {
  const resultById = new Map(input.results.map((result) => [result.id, result]));

  const statementStats = new Map<
    string,
    { text: string; sentCount: number; repliedCount: number }
  >();
  for (const statement of input.problemStatements) {
    statementStats.set(statement.id, {
      text: statement.text,
      sentCount: 0,
      repliedCount: 0,
    });
  }

  const sourceStats = new Map<
    Source,
    { sentCount: number; repliedCount: number }
  >();
  for (const source of ALL_SOURCES) {
    sourceStats.set(source, { sentCount: 0, repliedCount: 0 });
  }

  const reasons: Record<NotFitReason, number> = {
    wrong_problem: 0,
    wrong_person: 0,
    too_old: 0,
    other: 0,
  };

  let totalSent = 0;
  let totalReplied = 0;
  let notFitCount = 0;

  const seenResultIds = new Set<string>();

  for (const entry of input.trackerEntries) {
    if (seenResultIds.has(entry.result_id)) {
      continue;
    }
    const result = resultById.get(entry.result_id);
    if (!result) {
      continue;
    }
    seenResultIds.add(entry.result_id);

    if (entry.status === "not_fit") {
      notFitCount += 1;
      if (entry.not_fit_reason && entry.not_fit_reason in reasons) {
        reasons[entry.not_fit_reason] += 1;
      }
      continue;
    }

    const isSent = SENT_STATUS_SET.has(entry.status);
    const isReplied = REPLIED_STATUS_SET.has(entry.status);

    if (!isSent) {
      continue;
    }

    totalSent += 1;
    if (isReplied) {
      totalReplied += 1;
    }

    const srcBucket = sourceStats.get(result.source);
    if (srcBucket) {
      srcBucket.sentCount += 1;
      if (isReplied) {
        srcBucket.repliedCount += 1;
      }
    }

    if (result.problem_statement_id) {
      const stmtBucket = statementStats.get(result.problem_statement_id);
      if (stmtBucket) {
        stmtBucket.sentCount += 1;
        if (isReplied) {
          stmtBucket.repliedCount += 1;
        }
      }
    }
  }

  const byStatement: StatementWhatWorked[] = input.problemStatements.map(
    (statement) => {
      const bucket = statementStats.get(statement.id) ?? {
        text: statement.text,
        sentCount: 0,
        repliedCount: 0,
      };
      return {
        statementId: statement.id,
        text: bucket.text,
        sentCount: bucket.sentCount,
        repliedCount: bucket.repliedCount,
        replyRate:
          bucket.sentCount > 0 ? bucket.repliedCount / bucket.sentCount : null,
      };
    }
  );

  const bySource: SourceWhatWorked[] = ALL_SOURCES.map((source) => {
    const bucket = sourceStats.get(source) ?? {
      sentCount: 0,
      repliedCount: 0,
    };
    return {
      source,
      sentCount: bucket.sentCount,
      repliedCount: bucket.repliedCount,
      replyRate:
        bucket.sentCount > 0 ? bucket.repliedCount / bucket.sentCount : null,
    };
  });

  const totalResults = input.results.length;
  const notFit: NotFitSummary = {
    count: notFitCount,
    totalResults,
    share: totalResults > 0 ? notFitCount / totalResults : 0,
    reasons,
  };

  const winningStatementIds = byStatement
    .filter((statement) => statement.repliedCount > 0)
    .map((statement) => statement.statementId);

  return {
    totalSent,
    totalReplied,
    hasEnoughData: totalSent >= MIN_SENT_FOR_RATES,
    byStatement,
    bySource,
    notFit,
    winningStatementIds,
  };
}
