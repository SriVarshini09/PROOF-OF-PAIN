"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  TrackerControls,
  type TrackerControlsEntry,
} from "@/components/tracker-controls";
import { WeeklyGoalBar } from "@/components/weekly-goal-bar";
import type { NotFitReason, TrackerStatus } from "@/lib/db/types";
import type { Source } from "@/lib/fetchers/types";
import {
  formatShortDate,
  SOURCE_LABELS,
  truncateSnippet,
} from "@/lib/search-results";
import { computeTrackerSummary, TRACKER_STATUSES } from "@/lib/tracker/stats";

export interface TrackerListItem {
  result_id: string;
  status: TrackerStatus;
  not_fit_reason: NotFitReason | null;
  note: string | null;
  updated_at: string;
  search_id: string;
  search_product_text: string;
  source: Source;
  url: string;
  author_name: string | null;
  author_profile_url: string | null;
  company_name: string | null;
  posted_at: string | null;
  title: string | null;
  quote: string | null;
  pain_score: number | null;
}

export interface TrackerListProps {
  initialItems: TrackerListItem[];
}

type StatusFilter = "all" | TrackerStatus;

const SOURCE_BADGE_STYLES: Record<Source, string> = {
  hn: "bg-orange-50 text-orange-800 border-orange-200",
  github: "bg-gray-100 text-gray-800 border-gray-200",
  stackexchange: "bg-blue-50 text-blue-800 border-blue-200",
  web: "bg-emerald-50 text-emerald-800 border-emerald-200",
};

export function TrackerList({ initialItems }: TrackerListProps) {
  const [items, setItems] = useState<TrackerListItem[]>(initialItems);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const summary = useMemo(() => computeTrackerSummary(items), [items]);

  const filteredItems = useMemo(() => {
    if (statusFilter === "all") {
      return items;
    }
    return items.filter((item) => item.status === statusFilter);
  }, [items, statusFilter]);

  function handleEntryChange(updated: TrackerControlsEntry) {
    setItems((prev) =>
      prev.map((item) =>
        item.result_id === updated.result_id
          ? {
              ...item,
              status: updated.status,
              not_fit_reason: updated.not_fit_reason,
              note: updated.note,
              updated_at: updated.updated_at,
            }
          : item
      )
    );
  }

  return (
    <div className="space-y-6">
      <WeeklyGoalBar
        weeklyStarted={summary.weeklyStarted}
        weeklyGoal={summary.weeklyGoal}
        counts={summary.counts}
      />

      {items.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-gray-200 bg-white p-4">
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Filter by status"
          >
            <button
              type="button"
              onClick={() => setStatusFilter("all")}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                statusFilter === "all"
                  ? "bg-gray-900 text-white"
                  : "bg-gray-100 text-gray-700 hover:bg-gray-200"
              }`}
            >
              All ({items.length})
            </button>

            {TRACKER_STATUSES.map((option) => {
              const active = statusFilter === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setStatusFilter(option.value)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    active
                      ? "bg-gray-900 text-white"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  }`}
                >
                  {option.label} ({summary.counts[option.value]})
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white p-10 text-center space-y-4">
          <p className="text-sm text-gray-600">
            You have not tracked any conversations yet. Open a search and update
            a person&apos;s status to track your outreach here.
          </p>
          <div>
            <Link
              href="/app"
              className="inline-block rounded-lg bg-gray-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-800"
            >
              Go to searches
            </Link>
          </div>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center space-y-3">
          <p className="text-sm text-gray-600">
            No tracked people with this status yet.
          </p>
          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-50"
          >
            Show all
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredItems.map((item) => {
            const authorLabel = item.author_name?.trim() || "Unknown author";
            const companyLabel = item.company_name?.trim() || null;
            const quoteSource = item.quote?.trim() || item.title?.trim() || "";
            const snippet = quoteSource ? truncateSnippet(quoteSource, 240) : "";
            const updatedDate = formatShortDate(item.updated_at);
            const searchLabel = truncateSnippet(item.search_product_text, 64);

            return (
              <article
                key={item.result_id}
                className="rounded-xl border border-gray-200 bg-white p-5 shadow-xs space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-medium ${SOURCE_BADGE_STYLES[item.source]}`}
                    >
                      {SOURCE_LABELS[item.source]}
                    </span>

                    <span className="font-medium text-gray-800">
                      {item.author_profile_url ? (
                        <a
                          href={item.author_profile_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline decoration-gray-300 underline-offset-2 hover:text-gray-900 hover:decoration-gray-600"
                        >
                          {authorLabel}
                        </a>
                      ) : (
                        authorLabel
                      )}
                    </span>

                    {companyLabel ? (
                      <span className="text-gray-500">· {companyLabel}</span>
                    ) : null}

                    {updatedDate ? (
                      <span className="text-gray-500">
                        · Updated {updatedDate}
                      </span>
                    ) : null}
                  </div>

                  {typeof item.pain_score === "number" ? (
                    <span className="inline-flex items-center rounded-full border border-gray-200 bg-gray-50 px-2.5 py-0.5 text-xs font-semibold text-gray-700">
                      Pain {item.pain_score}/5
                    </span>
                  ) : null}
                </div>

                {snippet ? (
                  <blockquote className="text-sm leading-relaxed text-gray-900 sm:text-base">
                    &ldquo;{snippet}&rdquo;
                  </blockquote>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-100 pt-3 text-sm">
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-medium text-gray-900 underline decoration-gray-300 underline-offset-4 hover:decoration-gray-900"
                  >
                    See the original &rarr;
                  </a>

                  <Link
                    href={`/app/search/${item.search_id}`}
                    className="text-xs font-medium text-gray-600 hover:text-gray-900"
                  >
                    Search: {searchLabel} &rarr;
                  </Link>
                </div>

                <div className="border-t border-gray-100 pt-4">
                  <TrackerControls
                    resultId={item.result_id}
                    initialStatus={item.status}
                    initialNotFitReason={item.not_fit_reason}
                    initialNote={item.note}
                    onChange={handleEntryChange}
                  />
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
