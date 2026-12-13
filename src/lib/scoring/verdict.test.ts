import { describe, expect, it } from "vitest";
import { computeVerdict, type SourceHealthMap, type VerdictEvidenceSample } from "./verdict";

const healthySources: SourceHealthMap = {
  exa: "ok",
  fallback: "ok",
  hacker_news: "ok",
  github: "ok",
  stack_exchange: "ok",
};

function makeEvidence(count: number, fundedCount: number, painScore = 4): VerdictEvidenceSample[] {
  return Array.from({ length: count }, (_, idx) => ({
    painScore,
    budgetTier: idx < fundedCount ? "active_spend" : "none",
    ageDays: 10,
  }));
}

describe("verdict deterministic engine", () => {
  it("returns Go when >=20 strong matches and >=5 funded", () => {
    const res = computeVerdict({
      evidence: makeEvidence(20, 5),
      sourceHealth: healthySources,
    });
    expect(res.verdict).toBe("go");
    expect(res.label).toBe("Go");
    expect(res.isPartial).toBe(false);
    expect(res.strongCount).toBe(20);
    expect(res.fundedCount).toBe(5);
  });

  it("returns Go (Hobby-Risk Warning) when >=20 strong matches and <5 funded", () => {
    const res = computeVerdict({
      evidence: makeEvidence(22, 4),
      sourceHealth: healthySources,
    });
    expect(res.verdict).toBe("go_hobby_risk");
    expect(res.label).toBe("Go (Hobby-Risk Warning)");
  });

  it("returns Maybe for 5 to 19 strong matches", () => {
    expect(
      computeVerdict({ evidence: makeEvidence(5, 2), sourceHealth: healthySources }).verdict
    ).toBe("maybe");
    expect(
      computeVerdict({ evidence: makeEvidence(19, 10), sourceHealth: healthySources }).verdict
    ).toBe("maybe");
  });

  it("returns Rethink for <5 strong matches across healthy sources", () => {
    const res = computeVerdict({
      evidence: [
        ...makeEvidence(4, 2, 4),
        ...makeEvidence(15, 5, 3), // pain < 4 ignored
        { painScore: 5, budgetTier: "active_spend", ageDays: 95 }, // >90d ignored
      ],
      sourceHealth: healthySources,
    });
    expect(res.verdict).toBe("rethink");
    expect(res.strongCount).toBe(4);
  });

  it("returns Partial Scan when >=2 core fetchers failed/skipped and strongCount < 20", () => {
    const res = computeVerdict({
      evidence: makeEvidence(3, 1),
      sourceHealth: {
        exa: "ok",
        hacker_news: "failed",
        github: "skipped",
        stack_exchange: "ok",
      },
    });
    expect(res.verdict).toBe("partial_scan");
    expect(res.label).toBe("Partial Scan");
    expect(res.isPartial).toBe(true);
    expect(res.allowFreeRetry).toBe(true);
  });

  it("returns Partial Scan when Exa + fallback both failed and strongCount < 20", () => {
    const res = computeVerdict({
      evidence: makeEvidence(2, 0),
      sourceHealth: {
        exa: "failed",
        fallback: "failed",
        hacker_news: "ok",
        github: "ok",
        stack_exchange: "ok",
      },
    });
    expect(res.verdict).toBe("partial_scan");
    expect(res.isPartial).toBe(true);
  });

  it("still returns Go if >=20 strong matches were found despite degraded sources", () => {
    const res = computeVerdict({
      evidence: makeEvidence(21, 6),
      sourceHealth: {
        exa: "failed",
        fallback: "failed",
        hacker_news: "ok",
        github: "ok",
        stack_exchange: "ok",
      },
    });
    expect(res.verdict).toBe("go");
    expect(res.isPartial).toBe(false);
  });
});
