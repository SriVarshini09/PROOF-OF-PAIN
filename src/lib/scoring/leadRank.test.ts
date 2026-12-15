import { describe, expect, it } from "vitest";
import {
  calculateLeadRank,
  scoreBudgetAndIntent,
  scoreFreshness,
  scorePainSeverity,
  scoreReachability,
} from "./leadRank";

describe("leadRank deterministic scoring", () => {
  it("maps pain severity nonlinearly (0-40)", () => {
    expect(scorePainSeverity(5)).toBe(40);
    expect(scorePainSeverity(4)).toBe(30);
    expect(scorePainSeverity(3)).toBe(15);
    expect(scorePainSeverity(2)).toBe(0);
    expect(scorePainSeverity(1)).toBe(0);
  });

  it("scores budget proof & switching intent (0-30)", () => {
    expect(scoreBudgetAndIntent("active_spend", "seeking_alternative")).toBe(30);
    expect(scoreBudgetAndIntent("active_spend", "venting")).toBe(23);
    expect(scoreBudgetAndIntent("workaround", "seeking_alternative")).toBe(22);
    expect(scoreBudgetAndIntent("workaround", "venting")).toBe(15);
    expect(scoreBudgetAndIntent("none", "seeking_alternative")).toBe(10);
    expect(scoreBudgetAndIntent("none", "venting")).toBe(3);
    expect(scoreBudgetAndIntent("none", "other")).toBe(0);
  });

  it("scores freshness buckets (0-20)", () => {
    expect(scoreFreshness(0)).toBe(20);
    expect(scoreFreshness(7)).toBe(20);
    expect(scoreFreshness(8)).toBe(14);
    expect(scoreFreshness(30)).toBe(14);
    expect(scoreFreshness(31)).toBe(8);
    expect(scoreFreshness(60)).toBe(8);
    expect(scoreFreshness(61)).toBe(4);
    expect(scoreFreshness(90)).toBe(4);
    expect(scoreFreshness(91)).toBe(0);
  });

  it("scores reachability (-6 to +10)", () => {
    expect(
      scoreReachability({
        isReplyFriendlyThread: true,
        hasPublicAuthorLink: true,
        isLockedOrArchivedThread: false,
      })
    ).toBe(10);

    expect(
      scoreReachability({
        isReplyFriendlyThread: true,
        hasPublicAuthorLink: false,
        isLockedOrArchivedThread: true,
      })
    ).toBe(-6);

    expect(
      scoreReachability({
        isReplyFriendlyThread: false,
        hasPublicAuthorLink: true,
        isLockedOrArchivedThread: true,
      })
    ).toBe(-2);
  });

  it("computes maximum 100 and clamps negative totals to 0", () => {
    const perfect = calculateLeadRank({
      painScore: 5,
      budgetTier: "active_spend",
      intentType: "seeking_alternative",
      ageDays: 3,
      isReplyFriendlyThread: true,
      hasPublicAuthorLink: true,
      isLockedOrArchivedThread: false,
    });
    expect(perfect.score).toBe(100);

    const floor = calculateLeadRank({
      painScore: 1,
      budgetTier: "none",
      intentType: "other",
      ageDays: 95,
      isReplyFriendlyThread: false,
      hasPublicAuthorLink: false,
      isLockedOrArchivedThread: true,
    });
    expect(floor.rawTotal).toBe(-6);
    expect(floor.score).toBe(0);
  });
});
