"use client";

import { daysSinceUpdate, STALE_SENT_DAYS } from "@/lib/tracker/followups";

export interface FollowUpBadgeProps {
  updatedAt: string;
}

export function FollowUpBadge({ updatedAt }: FollowUpBadgeProps) {
  const days = daysSinceUpdate(updatedAt);

  if (days === null) {
    return null;
  }

  return (
    <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900">
      Follow up — sent {days}d ago
    </span>
  );
}

export interface FollowUpBannerProps {
  count: number;
  active: boolean;
  onToggle: () => void;
}

export function FollowUpBanner({
  count,
  active,
  onToggle,
}: FollowUpBannerProps) {
  if (count <= 0) {
    return null;
  }

  const message =
    count === 1
      ? `1 conversation sent ${STALE_SENT_DAYS}+ days ago has no reply yet`
      : `${count} conversations sent ${STALE_SENT_DAYS}+ days ago have no reply yet`;

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
    >
      <p className="font-medium">{message}</p>

      <button
        type="button"
        onClick={onToggle}
        aria-pressed={active}
        className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
          active
            ? "border-amber-900 bg-amber-900 text-white hover:bg-amber-800"
            : "border-amber-300 bg-white text-amber-900 hover:bg-amber-100"
        }`}
      >
        {active ? "Showing follow-ups" : "Show follow-ups"}
      </button>
    </div>
  );
}
