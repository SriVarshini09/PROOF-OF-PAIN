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
  new: "border-[#161513]/20 bg-[#FAF8F4] text-[#57534E]",
  sent: "border-[#2563EB]/40 bg-[#DBEAFE] text-[#1E40AF]",
  replied: "border-[#15803D]/40 bg-[#DCFCE7] text-[#166534]",
  call_booked: "border-[#D97706]/40 bg-[#FEF3C7] text-[#92400E]",
  paid: "border-[#15803D] bg-[#15803D] text-white",
  not_fit: "border-[#E11D48]/40 bg-[#FFE4E6] text-[#BE123C]",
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
      className="space-y-4 rounded-2xl border-2 border-[#161513]/15 bg-white p-5 shadow-[3px_3px_0px_#161513]"
    >
      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-sm font-semibold text-[#161513] sm:text-base">
            This week: {weeklyStarted} of {safeGoal} conversations started
          </p>
          <span className="font-mono text-xs font-semibold text-[#57534E]">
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
          className="h-3 w-full overflow-hidden rounded-full border border-[#161513] bg-[#FAF8F4]"
        >
          <div
            className={`h-full transition-all duration-300 ${
              goalReached ? "bg-[#15803D]" : "bg-[#E84D2B]"
            }`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {TRACKER_STATUSES.map((status) => (
          <span
            key={status.value}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold ${STATUS_BADGE_STYLES[status.value]}`}
          >
            <span>{status.label}</span>
            <span className="font-bold">{counts[status.value]}</span>
          </span>
        ))}
      </div>
    </section>
  );
}
