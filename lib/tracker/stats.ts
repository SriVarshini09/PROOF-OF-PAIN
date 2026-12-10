import type { NotFitReason, TrackerStatus } from "@/lib/db/types";

export const WEEKLY_CONVERSATION_GOAL = 10;

export const TRACKER_STATUSES: ReadonlyArray<{
  value: TrackerStatus;
  label: string;
}> = [
  { value: "new", label: "New" },
  { value: "sent", label: "Sent" },
  { value: "replied", label: "Replied" },
  { value: "call_booked", label: "Call booked" },
  { value: "paid", label: "Paid" },
  { value: "not_fit", label: "Not a fit" },
];

export const TRACKER_STATUS_LABELS: Record<TrackerStatus, string> = {
  new: "New",
  sent: "Sent",
  replied: "Replied",
  call_booked: "Call booked",
  paid: "Paid",
  not_fit: "Not a fit",
};

export const NOT_FIT_REASONS: ReadonlyArray<{
  value: NotFitReason;
  label: string;
}> = [
  { value: "wrong_problem", label: "Wrong problem" },
  { value: "wrong_person", label: "Wrong person" },
  { value: "too_old", label: "Too old" },
  { value: "other", label: "Other" },
];

export const NOT_FIT_REASON_LABELS: Record<NotFitReason, string> = {
  wrong_problem: "Wrong problem",
  wrong_person: "Wrong person",
  too_old: "Too old",
  other: "Other",
};

export const CONVERSATION_STARTED_STATUSES = [
  "sent",
  "replied",
  "call_booked",
  "paid",
] as const;

export interface TrackerSummaryEntry {
  status: TrackerStatus;
  updated_at: string;
}

export interface TrackerSummary {
  weeklyStarted: number;
  weeklyGoal: number;
  counts: Record<TrackerStatus, number>;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const WEEKLY_WINDOW_DAYS = 7;

const STARTED_STATUS_SET: ReadonlySet<TrackerStatus> = new Set(
  CONVERSATION_STARTED_STATUSES
);

export function computeTrackerSummary(
  entries: ReadonlyArray<TrackerSummaryEntry>,
  now: Date = new Date()
): TrackerSummary {
  const counts: Record<TrackerStatus, number> = {
    new: 0,
    sent: 0,
    replied: 0,
    call_booked: 0,
    paid: 0,
    not_fit: 0,
  };

  const nowMs = now.getTime();
  const cutoffMs = nowMs - WEEKLY_WINDOW_DAYS * MS_PER_DAY;
  let weeklyStarted = 0;

  for (const entry of entries) {
    counts[entry.status] += 1;

    if (!STARTED_STATUS_SET.has(entry.status)) {
      continue;
    }

    const updatedMs = Date.parse(entry.updated_at);
    if (!Number.isNaN(updatedMs) && !Number.isNaN(cutoffMs) && updatedMs >= cutoffMs) {
      weeklyStarted += 1;
    }
  }

  return {
    weeklyStarted,
    weeklyGoal: WEEKLY_CONVERSATION_GOAL,
    counts,
  };
}
