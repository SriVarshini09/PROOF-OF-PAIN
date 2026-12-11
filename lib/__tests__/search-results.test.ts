import { describe, expect, it } from "vitest";
import {
  formatShortDate,
  formatVerdictLine,
  isWithinDays,
  sliceVisibleResults,
  sortMatchingResults,
  truncateSnippet,
} from "../search-results";

describe("formatVerdictLine", () => {
  it("returns exact verdict copy for go, maybe, and rethink", () => {
    expect(formatVerdictLine("go", 24)).toBe(
      "Go: 24 people with strong proof. Start with these 10."
    );
    expect(formatVerdictLine("maybe", 9)).toBe(
      "Maybe: 9 people with strong proof. Worth testing, but sharpen your problem statement."
    );
    expect(formatVerdictLine("rethink", 2)).toBe(
      "Rethink: only 2 people with strong proof. Check your problem before you build more."
    );
  });
});

describe("sortMatchingResults", () => {
  it("sorts by pain_score descending, then posted_at newest first", () => {
    const input = [
      { id: "a", pain_score: 4, posted_at: "2026-01-01T00:00:00Z" },
      { id: "b", pain_score: 5, posted_at: "2026-02-01T00:00:00Z" },
      { id: "c", pain_score: 5, posted_at: "2026-10-01T00:00:00Z" },
      { id: "d", pain_score: null, posted_at: "2026-12-01T00:00:00Z" },
      { id: "e", pain_score: 4, posted_at: null },
    ];

    const sorted = sortMatchingResults(input);
    expect(sorted.map((r) => r.id)).toEqual(["c", "b", "a", "e", "d"]);
  });
});

describe("sliceVisibleResults", () => {
  const items = ["r1", "r2", "r3", "r4", "r5"];

  it("caps visible results at 3 when locked and reports lockedCount", () => {
    const locked = sliceVisibleResults(items, false);
    expect(locked).toEqual({
      visibleResults: ["r1", "r2", "r3"],
      totalCount: 5,
      lockedCount: 2,
    });
  });

  it("returns all results with lockedCount 0 when unlocked", () => {
    const unlocked = sliceVisibleResults(items, true);
    expect(unlocked).toEqual({
      visibleResults: ["r1", "r2", "r3", "r4", "r5"],
      totalCount: 5,
      lockedCount: 0,
    });
  });

  it("handles fewer than 3 results when locked without negative lockedCount", () => {
    const small = sliceVisibleResults(["r1", "r2"], false);
    expect(small).toEqual({
      visibleResults: ["r1", "r2"],
      totalCount: 2,
      lockedCount: 0,
    });
  });
});

describe("formatShortDate & truncateSnippet", () => {
  it("formats ISO dates in UTC and returns null for invalid/empty input", () => {
    expect(formatShortDate("2026-12-10T15:00:00Z")).toBe("Dec 10, 2026");
    expect(formatShortDate(null)).toBeNull();
    expect(formatShortDate("not-a-date")).toBeNull();
  });

  it("truncates long snippets cleanly", () => {
    expect(truncateSnippet("Short text", 50)).toBe("Short text");
    expect(truncateSnippet("a".repeat(20), 10)).toBe("aaaaaaaaa…");
  });
});

describe("isWithinDays", () => {
  it("enforces the day window inclusively and rejects null or invalid timestamps", () => {
    const nowMs = Date.parse("2026-12-10T12:00:00.000Z");
    const dayMs = 24 * 60 * 60 * 1000;

    expect(isWithinDays(new Date(nowMs - 29 * dayMs).toISOString(), 30, nowMs)).toBe(true);
    expect(isWithinDays(new Date(nowMs - 30 * dayMs).toISOString(), 30, nowMs)).toBe(true);
    expect(isWithinDays(new Date(nowMs - 31 * dayMs).toISOString(), 30, nowMs)).toBe(false);
    expect(isWithinDays(null, 30, nowMs)).toBe(false);
    expect(isWithinDays("not-a-date", 30, nowMs)).toBe(false);
  });
});
