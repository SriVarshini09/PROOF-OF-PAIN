"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { computeWhatWorked } from "@/lib/analytics/what-worked";
import type { NotFitReason, TrackerStatus } from "@/lib/db/types";
import type { Source } from "@/lib/fetchers/types";
import { SOURCE_LABELS } from "@/lib/search-results";
import { NOT_FIT_REASONS } from "@/lib/tracker/stats";

export interface WhatWorkedSectionProps {
  searchId: string;
  problemStatements: ReadonlyArray<{ id: string; text: string }>;
  results: ReadonlyArray<{
    id: string;
    source: Source;
    problem_statement_id: string | null;
  }>;
  trackerEntries: ReadonlyArray<{
    result_id: string;
    status: TrackerStatus;
    not_fit_reason: NotFitReason | null;
  }>;
  onSearchAgain?: () => void;
}

function formatPercent(rate: number | null): string {
  if (rate === null) {
    return "—";
  }
  return `${Math.round(rate * 100)}%`;
}

export function WhatWorkedSection({
  searchId,
  problemStatements,
  results,
  trackerEntries,
  onSearchAgain,
}: WhatWorkedSectionProps) {
  const router = useRouter();
  const [cloning, setCloning] = useState(false);
  const [cloneError, setCloneError] = useState<string | null>(null);

  const analytics = useMemo(
    () =>
      computeWhatWorked({
        problemStatements,
        results,
        trackerEntries,
      }),
    [problemStatements, results, trackerEntries]
  );

  const canCloneWinning = analytics.winningStatementIds.length > 0;

  async function handleSearchAgain() {
    if (cloning || !canCloneWinning) {
      return;
    }
    if (onSearchAgain) {
      onSearchAgain();
      return;
    }
    setCloning(true);
    setCloneError(null);

    try {
      const response = await fetch(
        `/api/searches/${encodeURIComponent(searchId)}/clone-winning`,
        { method: "POST" }
      );

      const body = (await response.json().catch(() => null)) as {
        searchId?: string;
        error?: string;
      } | null;

      if (!response.ok || !body?.searchId) {
        setCloneError(
          body?.error ?? "Could not start a new search. Try again."
        );
        setCloning(false);
        return;
      }

      router.push(`/app/search/${body.searchId}/problems`);
    } catch {
      setCloneError("Network error while creating search. Try again.");
      setCloning(false);
    }
  }

  return (
    <section
      aria-label="What worked"
      className="space-y-5 rounded-2xl border-2 border-[#161513]/15 bg-white p-5 shadow-[3px_3px_0px_#161513]"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-serif text-lg font-semibold text-[#161513]">
            What worked
          </h2>
          <p className="mt-0.5 text-xs text-[#57534E]">
            Track replies to see which problem statements and sources convert.
          </p>
        </div>

        <button
          type="button"
          onClick={handleSearchAgain}
          disabled={!canCloneWinning || cloning}
          className="rounded-lg border-2 border-[#161513] bg-[#E84D2B] px-3.5 py-2 text-xs font-semibold text-white shadow-[2px_2px_0px_#161513] transition-colors hover:bg-[#D44020] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {cloning ? "Starting..." : "Search again with what worked"}
        </button>
      </div>

      {cloneError ? (
        <p className="text-xs text-[#BE123C]" role="alert">
          {cloneError}
        </p>
      ) : null}

      {!analytics.hasEnoughData ? (
        <p className="text-sm text-[#57534E]">
          Send at least 5 messages to see what works.
        </p>
      ) : (
        <div className="space-y-5">
          <div className="space-y-2">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wide text-[#57534E]">
              Reply rate by problem statement
            </h3>
            {analytics.byStatement.length > 0 ? (
              <ul className="divide-y divide-[#161513]/10 rounded-xl border border-[#161513]/15 bg-[#FAF8F4]">
                {analytics.byStatement.map((item) => (
                  <li
                    key={item.statementId}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-sm"
                  >
                    <span className="text-[#161513]">{item.text}</span>
                    <span className="shrink-0 font-mono text-xs font-semibold text-[#161513]">
                      {formatPercent(item.replyRate)} ({item.repliedCount}/
                      {item.sentCount} sent)
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-[#78716C]">
                No problem statements recorded for this search.
              </p>
            )}
          </div>

          <div className="space-y-2">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wide text-[#57534E]">
              Reply rate by source
            </h3>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {analytics.bySource.map((item) => (
                <div
                  key={item.source}
                  className="space-y-1 rounded-xl border border-[#161513]/15 bg-[#FAF8F4] p-3"
                >
                  <p className="text-xs font-medium text-[#57534E]">
                    {SOURCE_LABELS[item.source]}
                  </p>
                  <p className="font-mono text-lg font-bold text-[#161513]">
                    {formatPercent(item.replyRate)}
                  </p>
                  <p className="font-mono text-xs text-[#78716C]">
                    {item.repliedCount}/{item.sentCount} sent
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {analytics.hasEnoughData || analytics.notFit.count > 0 ? (
        <div className="space-y-2 border-t border-[#161513]/10 pt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-mono text-xs font-semibold uppercase tracking-wide text-[#57534E]">
              Marked not a fit
            </h3>
            <span className="font-mono text-xs font-semibold text-[#161513]">
              {analytics.notFit.count} of {analytics.notFit.totalResults} (
              {formatPercent(analytics.notFit.share)})
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {NOT_FIT_REASONS.map((reason) => (
              <span
                key={reason.value}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#161513]/15 bg-[#FAF8F4] px-2.5 py-0.5 font-mono text-xs text-[#57534E]"
              >
                <span>{reason.label}</span>
                <span className="font-bold text-[#161513]">
                  {analytics.notFit.reasons[reason.value]}
                </span>
              </span>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
