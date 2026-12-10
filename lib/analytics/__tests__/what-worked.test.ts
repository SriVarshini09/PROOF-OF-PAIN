import { describe, expect, it } from "vitest";
import {
  computeWhatWorked,
  MIN_SENT_FOR_RATES,
  REPLIED_OR_LATER_STATUSES,
  SENT_OR_LATER_STATUSES,
} from "../what-worked";

describe("what-worked constants", () => {
  it("exports the expected minimum threshold and status groups", () => {
    expect(MIN_SENT_FOR_RATES).toBe(5);
    expect(SENT_OR_LATER_STATUSES).toEqual([
      "sent",
      "replied",
      "call_booked",
      "paid",
    ]);
    expect(REPLIED_OR_LATER_STATUSES).toEqual([
      "replied",
      "call_booked",
      "paid",
    ]);
  });
});

describe("computeWhatWorked", () => {
  const statements = [
    { id: "ps-1", text: "Manual invoice reconciliation wastes hours" },
    { id: "ps-2", text: "Stripe payouts do not match accounting exports" },
    { id: "ps-3", text: "Month-end close requires manual CSV cleanup" },
  ];

  it("sets hasEnoughData to false when fewer than 5 messages are sent", () => {
    const results = [
      { id: "r-1", source: "hn" as const, problem_statement_id: "ps-1" },
      { id: "r-2", source: "github" as const, problem_statement_id: "ps-1" },
      { id: "r-3", source: "stackexchange" as const, problem_statement_id: "ps-2" },
      { id: "r-4", source: "web" as const, problem_statement_id: "ps-2" },
      { id: "r-5", source: "hn" as const, problem_statement_id: "ps-3" },
    ];

    const analytics = computeWhatWorked({
      problemStatements: statements,
      results,
      trackerEntries: [
        { result_id: "r-1", status: "sent", not_fit_reason: null },
        { result_id: "r-2", status: "replied", not_fit_reason: null },
        { result_id: "r-3", status: "call_booked", not_fit_reason: null },
        { result_id: "r-4", status: "paid", not_fit_reason: null },
        { result_id: "r-5", status: "new", not_fit_reason: null },
      ],
    });

    expect(analytics.totalSent).toBe(4);
    expect(analytics.totalReplied).toBe(3);
    expect(analytics.hasEnoughData).toBe(false);
    expect(analytics.winningStatementIds).toEqual(["ps-1", "ps-2"]);
  });

  it("computes reply rates per statement and per source once 5 or more messages are sent", () => {
    const results = [
      { id: "r-1", source: "hn" as const, problem_statement_id: "ps-1" },
      { id: "r-2", source: "hn" as const, problem_statement_id: "ps-1" },
      { id: "r-3", source: "github" as const, problem_statement_id: "ps-1" },
      { id: "r-4", source: "github" as const, problem_statement_id: "ps-2" },
      { id: "r-5", source: "stackexchange" as const, problem_statement_id: "ps-2" },
      { id: "r-6", source: "web" as const, problem_statement_id: "ps-3" },
    ];

    const analytics = computeWhatWorked({
      problemStatements: statements,
      results,
      trackerEntries: [
        { result_id: "r-1", status: "sent", not_fit_reason: null },
        { result_id: "r-2", status: "replied", not_fit_reason: null },
        { result_id: "r-3", status: "call_booked", not_fit_reason: null },
        { result_id: "r-4", status: "paid", not_fit_reason: null },
        { result_id: "r-5", status: "sent", not_fit_reason: null },
        { result_id: "r-6", status: "sent", not_fit_reason: null },
      ],
    });

    expect(analytics.totalSent).toBe(6);
    expect(analytics.totalReplied).toBe(3);
    expect(analytics.hasEnoughData).toBe(true);

    expect(analytics.byStatement).toEqual([
      {
        statementId: "ps-1",
        text: "Manual invoice reconciliation wastes hours",
        sentCount: 3,
        repliedCount: 2,
        replyRate: 2 / 3,
      },
      {
        statementId: "ps-2",
        text: "Stripe payouts do not match accounting exports",
        sentCount: 2,
        repliedCount: 1,
        replyRate: 0.5,
      },
      {
        statementId: "ps-3",
        text: "Month-end close requires manual CSV cleanup",
        sentCount: 1,
        repliedCount: 0,
        replyRate: 0,
      },
    ]);

    expect(analytics.bySource).toEqual([
      { source: "hn", sentCount: 2, repliedCount: 1, replyRate: 0.5 },
      { source: "github", sentCount: 2, repliedCount: 2, replyRate: 1 },
      { source: "stackexchange", sentCount: 1, repliedCount: 0, replyRate: 0 },
      { source: "web", sentCount: 1, repliedCount: 0, replyRate: 0 },
    ]);

    expect(analytics.winningStatementIds).toEqual(["ps-1", "ps-2"]);
  });

  it("returns null replyRate when a statement or source has zero sent messages", () => {
    const results = [
      { id: "r-1", source: "hn" as const, problem_statement_id: "ps-1" },
    ];

    const analytics = computeWhatWorked({
      problemStatements: statements,
      results,
      trackerEntries: [],
    });

    expect(analytics.totalSent).toBe(0);
    expect(analytics.hasEnoughData).toBe(false);
    expect(analytics.byStatement.every((s) => s.replyRate === null)).toBe(true);
    expect(analytics.bySource.every((s) => s.replyRate === null)).toBe(true);
    expect(analytics.winningStatementIds).toEqual([]);
  });

  it("computes Not a fit share and breakdown across all four reasons", () => {
    const results = [
      { id: "r-1", source: "hn" as const, problem_statement_id: "ps-1" },
      { id: "r-2", source: "hn" as const, problem_statement_id: "ps-1" },
      { id: "r-3", source: "github" as const, problem_statement_id: "ps-2" },
      { id: "r-4", source: "stackexchange" as const, problem_statement_id: "ps-2" },
      { id: "r-5", source: "web" as const, problem_statement_id: "ps-3" },
      { id: "r-6", source: "hn" as const, problem_statement_id: "ps-1" },
      { id: "r-7", source: "github" as const, problem_statement_id: "ps-2" },
      { id: "r-8", source: "web" as const, problem_statement_id: "ps-3" },
    ];

    const analytics = computeWhatWorked({
      problemStatements: statements,
      results,
      trackerEntries: [
        { result_id: "r-1", status: "not_fit", not_fit_reason: "wrong_problem" },
        { result_id: "r-2", status: "not_fit", not_fit_reason: "wrong_person" },
        { result_id: "r-3", status: "not_fit", not_fit_reason: "too_old" },
        { result_id: "r-4", status: "not_fit", not_fit_reason: "other" },
        { result_id: "r-5", status: "sent", not_fit_reason: null },
        { result_id: "r-6", status: "replied", not_fit_reason: null },
      ],
    });

    expect(analytics.notFit).toEqual({
      count: 4,
      totalResults: 8,
      share: 0.5,
      reasons: {
        wrong_problem: 1,
        wrong_person: 1,
        too_old: 1,
        other: 1,
      },
    });
    expect(analytics.winningStatementIds).toEqual(["ps-1"]);
  });
});
