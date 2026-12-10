import type { TrackerStatus } from "@/lib/db/types";
import {
  TRACKER_STATUSES,
  WEEKLY_CONVERSATION_GOAL,
} from "@/lib/tracker/stats";

export interface WeeklyGoalBarProps {
  weeklyStarted: number;
  weeklyGoal?: number;
  counts: Record<TrackerStatus, number>;
}

const STATUS_BADGE_STYLES: Record<TrackerStatus, string> = {
  new: "border-gray-200 bg-gray-100 text-gray-700",
  sent: "border-blue-200 bg-blue-50 text-blue-800",
  replied: "border-indigo-200 bg-indigo-50 text-indigo-800",
  call_booked: "border-amber-200 bg-amber-50 text-amber-800",
  paid: "border-emerald-200 bg-emerald-50 text-emerald-800",
  not_fit: "border-red-200 bg-red-50 text-red-800",
};

export function WeeklyGoalBar({
  weeklyStarted,
  weeklyGoal = WEEKLY_CONVERSATION_GOAL,
  counts,
}: WeeklyGoalBarProps) {
  const safeGoal = weeklyGoal > 0 ? weeklyGoal : WEEKLY_CONVERSATION_GOAL;
  const progressPercent = Math.min(
    100,
    Math.round((Math.max(0, weeklyStarted) / safeGoal) * 100)
  );
  const goalReached = weeklyStarted >= safeGoal;

  return (
    <section
      aria-label="Weekly conversation goal"
      className="rounded-xl border border-gray-200 bg-white p-5 shadow-xs space-y-4"
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-semibold text-gray-900 sm:text-base">
            This week: {weeklyStarted} of {safeGoal} conversations started
          </p>
          <span className="text-xs text-gray-500">
            {goalReached
              ? "Weekly goal reached"
              : `${safeGoal - weeklyStarted} to go`}
          </span>
        </div>

        <div
          role="progressbar"
          aria-valuenow={weeklyStarted}
          aria-valuemin={0}
          aria-valuemax={safeGoal}
          aria-label="Weekly conversations started"
          className="h-2.5 w-full overflow-hidden rounded-full bg-gray-100"
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              goalReached ? "bg-emerald-600" : "bg-gray-900"
            }`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {TRACKER_STATUSES.map((status) => (
          <span
            key={status.value}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE_STYLES[status.value]}`}
          >
            <span>{status.label}</span>
            <span className="font-semibold">{counts[status.value]}</span>
          </span>
        ))}
      </div>
    </section>
  );
}
