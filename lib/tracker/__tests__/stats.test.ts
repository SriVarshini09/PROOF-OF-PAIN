import { describe, expect, it } from "vitest";
import {
  computeTrackerSummary,
  CONVERSATION_STARTED_STATUSES,
  NOT_FIT_REASONS,
  TRACKER_STATUSES,
  WEEKLY_CONVERSATION_GOAL,
} from "../stats";

const NOW = new Date("2026-12-10T12:00:00.000Z");

function daysAgo(days: number): string {
  return new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
}

describe("tracker constants", () => {
  it("exports weekly goal of 10 and expected status and reason labels", () => {
    expect(WEEKLY_CONVERSATION_GOAL).toBe(10);
    expect(CONVERSATION_STARTED_STATUSES).toEqual([
      "sent",
      "replied",
      "call_booked",
      "paid",
    ]);
    expect(TRACKER_STATUSES).toEqual([
      { value: "new", label: "New" },
      { value: "sent", label: "Sent" },
      { value: "replied", label: "Replied" },
      { value: "call_booked", label: "Call booked" },
      { value: "paid", label: "Paid" },
      { value: "not_fit", label: "Not a fit" },
    ]);
    expect(NOT_FIT_REASONS).toEqual([
      { value: "wrong_problem", label: "Wrong problem" },
      { value: "wrong_person", label: "Wrong person" },
      { value: "too_old", label: "Too old" },
      { value: "other", label: "Other" },
    ]);
  });
});

describe("computeTrackerSummary", () => {
  it("returns zeroes when given no entries", () => {
    const summary = computeTrackerSummary([], NOW);

    expect(summary).toEqual({
      weeklyStarted: 0,
      weeklyGoal: 10,
      counts: {
        new: 0,
        sent: 0,
        replied: 0,
        call_booked: 0,
        paid: 0,
        not_fit: 0,
      },
    });
  });

  it("includes entries updated within 7 days and excludes entries updated 8 days ago", () => {
    const summary = computeTrackerSummary(
      [
        { status: "sent", updated_at: daysAgo(6) },
        { status: "replied", updated_at: daysAgo(7) },
        { status: "sent", updated_at: daysAgo(8) },
      ],
      NOW
    );

    expect(summary.weeklyStarted).toBe(2);
    expect(summary.counts.sent).toBe(2);
    expect(summary.counts.replied).toBe(1);
  });

  it("excludes new and not_fit from weeklyStarted even when updated recently", () => {
    const summary = computeTrackerSummary(
      [
        { status: "new", updated_at: daysAgo(0) },
        { status: "not_fit", updated_at: daysAgo(1) },
        { status: "sent", updated_at: daysAgo(2) },
        { status: "replied", updated_at: daysAgo(3) },
        { status: "call_booked", updated_at: daysAgo(4) },
        { status: "paid", updated_at: daysAgo(5) },
      ],
      NOW
    );

    expect(summary.weeklyStarted).toBe(4);
    expect(summary.counts).toEqual({
      new: 1,
      sent: 1,
      replied: 1,
      call_booked: 1,
      paid: 1,
      not_fit: 1,
    });
  });

  it("counts all entries per status regardless of age and ignores invalid timestamps for weeklyStarted", () => {
    const summary = computeTrackerSummary(
      [
        { status: "sent", updated_at: "not-a-date" },
        { status: "call_booked", updated_at: daysAgo(15) },
        { status: "paid", updated_at: daysAgo(1) },
        { status: "not_fit", updated_at: daysAgo(20) },
      ],
      NOW
    );

    expect(summary.weeklyStarted).toBe(1);
    expect(summary.weeklyGoal).toBe(10);
    expect(summary.counts).toEqual({
      new: 0,
      sent: 1,
      replied: 0,
      call_booked: 1,
      paid: 1,
      not_fit: 1,
    });
  });
});
