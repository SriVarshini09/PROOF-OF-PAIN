import { describe, expect, it } from "vitest";
import {
  computeVerdict,
  isStrongResult,
  VERDICT_CONFIG,
  type VerdictCandidateResult,
} from "../verdict";

const FIXED_NOW = new Date("2026-12-10T12:00:00.000Z");

function daysAgoIso(days: number, now: Date = FIXED_NOW): string {
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
}

function makeStrongResult(overrides: Partial<VerdictCandidateResult> = {}): VerdictCandidateResult {
  return {
    is_match: true,
    pain_score: 4,
    posted_at: daysAgoIso(30),
    ...overrides,
  };
}

describe("VERDICT_CONFIG", () => {
  it("exposes the fixed verdict rule thresholds", () => {
    expect(VERDICT_CONFIG).toEqual({
      minPainScore: 4,
      maxAgeDays: 365,
      goThreshold: 20,
      maybeThreshold: 5,
    });
  });
});

describe("isStrongResult", () => {
  it("returns true for matching results with pain_score 4 or 5 within 365 days", () => {
    expect(isStrongResult(makeStrongResult({ pain_score: 4 }), FIXED_NOW)).toBe(true);
    expect(isStrongResult(makeStrongResult({ pain_score: 5 }), FIXED_NOW)).toBe(true);
  });

  it("returns false for pain_score below 4, null, non-integer, or above 5", () => {
    expect(isStrongResult(makeStrongResult({ pain_score: 3 }), FIXED_NOW)).toBe(false);
    expect(isStrongResult(makeStrongResult({ pain_score: 1 }), FIXED_NOW)).toBe(false);
    expect(isStrongResult(makeStrongResult({ pain_score: null }), FIXED_NOW)).toBe(false);
    expect(isStrongResult(makeStrongResult({ pain_score: 4.5 }), FIXED_NOW)).toBe(false);
    expect(isStrongResult(makeStrongResult({ pain_score: 6 }), FIXED_NOW)).toBe(false);
  });

  it("returns false when is_match is false", () => {
    expect(
      isStrongResult(makeStrongResult({ is_match: false, pain_score: 5 }), FIXED_NOW)
    ).toBe(false);
  });

  it("enforces the 365-day recency boundary inclusively and rejects null or invalid dates", () => {
    expect(
      isStrongResult(makeStrongResult({ posted_at: daysAgoIso(364) }), FIXED_NOW)
    ).toBe(true);
    expect(
      isStrongResult(makeStrongResult({ posted_at: daysAgoIso(365) }), FIXED_NOW)
    ).toBe(true);
    expect(
      isStrongResult(makeStrongResult({ posted_at: daysAgoIso(366) }), FIXED_NOW)
    ).toBe(false);
    expect(
      isStrongResult(makeStrongResult({ posted_at: null }), FIXED_NOW)
    ).toBe(false);
    expect(
      isStrongResult(makeStrongResult({ posted_at: "" }), FIXED_NOW)
    ).toBe(false);
    expect(
      isStrongResult(makeStrongResult({ posted_at: "not-a-valid-date" }), FIXED_NOW)
    ).toBe(false);
  });
});

describe("computeVerdict", () => {
  it("returns rethink for 0 and 4 strong results", () => {
    expect(computeVerdict([], FIXED_NOW)).toEqual({
      verdict: "rethink",
      strongCount: 0,
    });

    const fourStrong = Array.from({ length: 4 }, () => makeStrongResult());
    expect(computeVerdict(fourStrong, FIXED_NOW)).toEqual({
      verdict: "rethink",
      strongCount: 4,
    });
  });

  it("returns maybe for 5 and 19 strong results", () => {
    const fiveStrong = Array.from({ length: 5 }, () => makeStrongResult());
    expect(computeVerdict(fiveStrong, FIXED_NOW)).toEqual({
      verdict: "maybe",
      strongCount: 5,
    });

    const nineteenStrong = Array.from({ length: 19 }, () => makeStrongResult());
    expect(computeVerdict(nineteenStrong, FIXED_NOW)).toEqual({
      verdict: "maybe",
      strongCount: 19,
    });
  });

  it("returns go for 20 and 35 strong results", () => {
    const twentyStrong = Array.from({ length: 20 }, () => makeStrongResult());
    expect(computeVerdict(twentyStrong, FIXED_NOW)).toEqual({
      verdict: "go",
      strongCount: 20,
    });

    const thirtyFiveStrong = Array.from({ length: 35 }, () =>
      makeStrongResult({ pain_score: 5 })
    );
    expect(computeVerdict(thirtyFiveStrong, FIXED_NOW)).toEqual({
      verdict: "go",
      strongCount: 35,
    });
  });

  it("ignores non-strong results when computing strongCount and verdict", () => {
    const mixed: VerdictCandidateResult[] = [
      ...Array.from({ length: 5 }, () => makeStrongResult({ pain_score: 5 })),
      ...Array.from({ length: 10 }, () => makeStrongResult({ pain_score: 3 })),
      ...Array.from({ length: 10 }, () => makeStrongResult({ is_match: false })),
      ...Array.from({ length: 10 }, () => makeStrongResult({ posted_at: daysAgoIso(366) })),
      ...Array.from({ length: 5 }, () => makeStrongResult({ posted_at: null })),
    ];

    expect(computeVerdict(mixed, FIXED_NOW)).toEqual({
      verdict: "maybe",
      strongCount: 5,
    });
  });
});
