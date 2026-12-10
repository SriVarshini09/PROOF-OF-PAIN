import type { TrackerStatus } from "@/lib/db/types";

export const STALE_SENT_DAYS = 4;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface FollowUpEntry {
  status: TrackerStatus;
  updated_at: string;
}

export function daysSinceUpdate(
  updatedAt: string,
  now: Date = new Date()
): number | null {
  if (!updatedAt || !updatedAt.trim()) {
    return null;
  }

  const updatedMs = Date.parse(updatedAt);
  const nowMs = now.getTime();

  if (Number.isNaN(updatedMs) || Number.isNaN(nowMs)) {
    return null;
  }

  const elapsedMs = nowMs - updatedMs;
  if (elapsedMs < 0) {
    return 0;
  }

  return Math.floor(elapsedMs / MS_PER_DAY);
}

export function isNeedsFollowUp(
  entry: FollowUpEntry,
  now: Date = new Date(),
  thresholdDays: number = STALE_SENT_DAYS
): boolean {
  if (entry.status !== "sent") {
    return false;
  }

  const days = daysSinceUpdate(entry.updated_at, now);
  if (days === null) {
    return false;
  }

  return days >= thresholdDays;
}

export function countNeedsFollowUp(
  entries: ReadonlyArray<FollowUpEntry>,
  now: Date = new Date(),
  thresholdDays: number = STALE_SENT_DAYS
): number {
  let count = 0;

  for (const entry of entries) {
    if (isNeedsFollowUp(entry, now, thresholdDays)) {
      count += 1;
    }
  }

  return count;
}
