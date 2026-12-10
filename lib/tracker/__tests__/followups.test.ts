import { describe, expect, it } from "vitest";
import type { TrackerStatus } from "@/lib/db/types";
import {
  countNeedsFollowUp,
  daysSinceUpdate,
  isNeedsFollowUp,
  STALE_SENT_DAYS,
} from "../followups";

const NOW = new Date("2026-12-10T12:00:00.000Z");
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function daysAgo(days: number): string {
  return new Date(NOW.getTime() - days * MS_PER_DAY).toISOString();
}

describe("STALE_SENT_DAYS", () => {
  it("defaults to 4 days", () => {
    expect(STALE_SENT_DAYS).toBe(4);
  });
});

describe("daysSinceUpdate", () => {
  it("returns whole days elapsed for valid ISO timestamps", () => {
    expect(daysSinceUpdate(daysAgo(0), NOW)).toBe(0);
    expect(daysSinceUpdate(daysAgo(3), NOW)).toBe(3);
    expect(daysSinceUpdate(daysAgo(3.9), NOW)).toBe(3);
    expect(daysSinceUpdate(daysAgo(4), NOW)).toBe(4);
    expect(daysSinceUpdate(daysAgo(6.5), NOW)).toBe(6);
  });

  it("clamps slightly future timestamps to 0", () => {
    const future = new Date(NOW.getTime() + 60 * 60 * 1000).toISOString();
    expect(daysSinceUpdate(future, NOW)).toBe(0);
  });

  it("returns null for invalid or empty dates", () => {
    expect(daysSinceUpdate("not-a-date", NOW)).toBeNull();
    expect(daysSinceUpdate("", NOW)).toBeNull();
    expect(daysSinceUpdate("   ", NOW)).toBeNull();
    expect(daysSinceUpdate(daysAgo(5), new Date("invalid"))).toBeNull();
  });
});

describe("isNeedsFollowUp", () => {
  it("returns false for sent entries updated 3 days ago", () => {
    expect(
      isNeedsFollowUp({ status: "sent", updated_at: daysAgo(3) }, NOW)
    ).toBe(false);
  });

  it("returns true for sent entries updated exactly 4 days ago", () => {
    expect(
      isNeedsFollowUp({ status: "sent", updated_at: daysAgo(4) }, NOW)
    ).toBe(true);
  });

  it("returns true for sent entries updated 6 days ago", () => {
    expect(
      isNeedsFollowUp({ status: "sent", updated_at: daysAgo(6) }, NOW)
    ).toBe(true);
  });

  it("returns false for sent entries with an invalid date", () => {
    expect(
      isNeedsFollowUp({ status: "sent", updated_at: "not-a-date" }, NOW)
    ).toBe(false);
    expect(isNeedsFollowUp({ status: "sent", updated_at: "" }, NOW)).toBe(
      false
    );
  });

  it("returns false for all non-sent statuses even if 10 days old", () => {
    const nonSentStatuses: TrackerStatus[] = [
      "new",
      "replied",
      "call_booked",
      "paid",
      "not_fit",
    ];

    for (const status of nonSentStatuses) {
      expect(
        isNeedsFollowUp({ status, updated_at: daysAgo(10) }, NOW)
      ).toBe(false);
    }
  });

  it("respects custom thresholdDays", () => {
    expect(
      isNeedsFollowUp({ status: "sent", updated_at: daysAgo(2) }, NOW, 2)
    ).toBe(true);
    expect(
      isNeedsFollowUp({ status: "sent", updated_at: daysAgo(4) }, NOW, 5)
    ).toBe(false);
  });
});

describe("countNeedsFollowUp", () => {
  it("counts only stale sent entries", () => {
    const entries: Array<{ status: TrackerStatus; updated_at: string }> = [
      { status: "sent", updated_at: daysAgo(3) },
      { status: "sent", updated_at: daysAgo(4) },
      { status: "sent", updated_at: daysAgo(6) },
      { status: "sent", updated_at: "invalid-date" },
      { status: "new", updated_at: daysAgo(10) },
      { status: "replied", updated_at: daysAgo(10) },
      { status: "call_booked", updated_at: daysAgo(10) },
      { status: "paid", updated_at: daysAgo(10) },
      { status: "not_fit", updated_at: daysAgo(10) },
    ];

    expect(countNeedsFollowUp(entries, NOW)).toBe(2);
  });

  it("returns 0 for an empty list", () => {
    expect(countNeedsFollowUp([], NOW)).toBe(0);
  });

  it("supports custom thresholdDays", () => {
    const entries: Array<{ status: TrackerStatus; updated_at: string }> = [
      { status: "sent", updated_at: daysAgo(2) },
      { status: "sent", updated_at: daysAgo(5) },
      { status: "replied", updated_at: daysAgo(10) },
    ];

    expect(countNeedsFollowUp(entries, NOW, 2)).toBe(2);
    expect(countNeedsFollowUp(entries, NOW, 6)).toBe(0);
  });
});
