import { describe, expect, it } from "vitest";
import { computeWhatWorked } from "@/lib/analytics/what-worked";
import {
  createDemoSampleSearch,
  DEMO_SAMPLE_SEARCH,
} from "@/lib/demo/sample-search";
import { countWords, MAX_DRAFT_WORDS } from "@/lib/draft-words";
import type { Source } from "@/lib/fetchers/types";
import { BLOCKED_DOMAINS, isBlockedHostname } from "@/lib/fetchers/websearch";
import { computeTrackerSummary } from "@/lib/tracker/stats";
import { computeVerdict, isStrongResult } from "@/lib/verdict";

const ALLOWED_SOURCES: ReadonlySet<Source> = new Set([
  "hn",
  "github",
  "stackexchange",
  "web",
]);

const EMAIL_PATTERN = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i;
const PHONE_PATTERN =
  /(?:\+?\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}/;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

describe("demo sample search", () => {
  const fixedNow = new Date("2026-12-10T12:00:00.000Z");
  const sample = createDemoSampleSearch(fixedNow);

  it("has 3 problem statements and 8 proof cards across all 4 allowed sources", () => {
    expect(sample.problemStatements).toHaveLength(3);
    expect(sample.results).toHaveLength(8);

    const sourcesSeen = new Set<Source>();
    for (const result of sample.results) {
      expect(ALLOWED_SOURCES.has(result.source)).toBe(true);
      sourcesSeen.add(result.source);
    }

    expect(sourcesSeen).toEqual(ALLOWED_SOURCES);
  });

  it("never uses blocked domains in any URL", () => {
    const urlsToCheck: string[] = [sample.productUrl];
    for (const result of sample.results) {
      urlsToCheck.push(result.url);
      if (result.author_profile_url) {
        urlsToCheck.push(result.author_profile_url);
      }
    }

    for (const rawUrl of urlsToCheck) {
      const parsed = new URL(rawUrl);
      expect(parsed.protocol === "https:" || parsed.protocol === "http:").toBe(
        true
      );
      expect(isBlockedHostname(parsed.hostname)).toBe(false);
      for (const blocked of BLOCKED_DOMAINS) {
        expect(parsed.hostname.toLowerCase()).not.toContain(blocked);
      }
    }
  });

  it("contains zero email addresses or phone numbers in any text field", () => {
    const allStrings: string[] = [
      sample.productName,
      sample.productText,
      sample.productUrl,
      ...sample.problemStatements.map((ps) => ps.text),
      ...Object.values(sample.initialDrafts),
      ...Object.values(sample.initialTracker).map((t) => t.note ?? ""),
    ];

    for (const result of sample.results) {
      allStrings.push(
        result.url,
        result.author_name ?? "",
        result.author_profile_url ?? "",
        result.title ?? "",
        result.quote ?? "",
        result.company_name ?? "",
        result.reason ?? ""
      );
    }

    for (const text of allStrings) {
      expect(EMAIL_PATTERN.test(text)).toBe(false);
      expect(PHONE_PATTERN.test(text)).toBe(false);
    }
  });

  it("has valid dates within the last 90 days and pain scores between 3 and 5", () => {
    const nowMs = fixedNow.getTime();
    const minMs = nowMs - 90 * MS_PER_DAY;

    for (const result of sample.results) {
      expect(result.posted_at).toBeTruthy();
      const postedMs = Date.parse(result.posted_at ?? "");
      expect(Number.isNaN(postedMs)).toBe(false);
      expect(postedMs).toBeGreaterThanOrEqual(minMs);
      expect(postedMs).toBeLessThanOrEqual(nowMs);

      expect(typeof result.pain_score).toBe("number");
      expect(result.pain_score).toBeGreaterThanOrEqual(3);
      expect(result.pain_score).toBeLessThanOrEqual(5);
    }
  });

  it("provides pre-written drafts strictly under 80 words for every strong card", () => {
    const strongResults = sample.results.filter((result) =>
      isStrongResult(result, fixedNow)
    );
    expect(strongResults.length).toBeGreaterThanOrEqual(5);

    for (const strong of strongResults) {
      const draft = sample.initialDrafts[strong.id];
      expect(draft).toBeDefined();
      expect(countWords(draft)).toBeGreaterThan(0);
      expect(countWords(draft)).toBeLessThan(MAX_DRAFT_WORDS);
    }

    for (const draft of Object.values(sample.initialDrafts)) {
      expect(countWords(draft)).toBeGreaterThan(0);
      expect(countWords(draft)).toBeLessThan(MAX_DRAFT_WORDS);
    }
  });

  it("matches computeVerdict deterministically", () => {
    const computed = computeVerdict(sample.results, fixedNow);
    expect(sample.verdict).toBe(computed.verdict);
    expect(sample.strongCount).toBe(computed.strongCount);

    const defaultComputed = computeVerdict(DEMO_SAMPLE_SEARCH.results);
    expect(DEMO_SAMPLE_SEARCH.verdict).toBe(defaultComputed.verdict);
    expect(DEMO_SAMPLE_SEARCH.strongCount).toBe(defaultComputed.strongCount);
  });

  it("ships with at least 6 active tracker entries so WeeklyGoalBar and WhatWorked render immediately", () => {
    const entries = Object.values(sample.initialTracker);
    const nonNewEntries = entries.filter((entry) => entry.status !== "new");
    expect(nonNewEntries.length).toBeGreaterThanOrEqual(6);

    const summary = computeTrackerSummary(entries, fixedNow);
    expect(summary.weeklyStarted).toBeGreaterThanOrEqual(5);

    const analytics = computeWhatWorked({
      problemStatements: sample.problemStatements,
      results: sample.results,
      trackerEntries: entries,
    });
    expect(analytics.hasEnoughData).toBe(true);
    expect(analytics.totalSent).toBeGreaterThanOrEqual(5);
    expect(analytics.totalReplied).toBeGreaterThan(0);
    expect(analytics.notFit.count).toBeGreaterThan(0);
  });
});
