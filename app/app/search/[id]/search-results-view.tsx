"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ProofCard, type ProofCardResult } from "@/components/proof-card";
import type { Verdict } from "@/lib/db/types";
import type { Source } from "@/lib/fetchers/types";
import { formatVerdictLine, SOURCE_LABELS } from "@/lib/search-results";

export interface SearchResultsViewProps {
  searchId: string;
  verdict: Verdict;
  strongCount: number;
  unlocked: boolean;
  results: ProofCardResult[];
  totalCount: number;
  lockedCount: number;
  creditBalance: number;
}

type SourceFilter = "all" | Source;

const SOURCE_FILTER_OPTIONS: Array<{ value: SourceFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "hn", label: SOURCE_LABELS.hn },
  { value: "github", label: SOURCE_LABELS.github },
  { value: "stackexchange", label: SOURCE_LABELS.stackexchange },
  { value: "web", label: SOURCE_LABELS.web },
];

const VERDICT_BANNER_STYLES: Record<Verdict, string> = {
  go: "border-emerald-200 bg-emerald-50 text-emerald-950",
  maybe: "border-amber-200 bg-amber-50 text-amber-950",
  rethink: "border-red-200 bg-red-50 text-red-950",
};

export function SearchResultsView({
  searchId,
  verdict,
  strongCount,
  unlocked,
  results,
  totalCount,
  lockedCount,
  creditBalance,
}: SearchResultsViewProps) {
  const router = useRouter();
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [highPainOnly, setHighPainOnly] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const filteredResults = useMemo(() => {
    return results.filter((item) => {
      if (sourceFilter !== "all" && item.source !== sourceFilter) {
        return false;
      }
      if (highPainOnly && (item.pain_score === null || item.pain_score < 4)) {
        return false;
      }
      return true;
    });
  }, [highPainOnly, results, sourceFilter]);

  async function handleUnlock() {
    setUnlocking(true);
    setUnlockError(null);

    try {
      const response = await fetch(`/api/searches/${searchId}/unlock`, {
        method: "POST",
      });

      if (response.status === 402) {
        const body = (await response.json().catch(() => null)) as {
          buyUrl?: string;
        } | null;
        router.push(body?.buyUrl ?? "/app/buy");
        return;
      }

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        setUnlockError(body?.error ?? "Could not unlock results. Try again.");
        setUnlocking(false);
        return;
      }

      router.refresh();
    } catch {
      setUnlockError("Network error while unlocking. Try again.");
      setUnlocking(false);
    }
  }

  return (
    <div className="space-y-6">
      <div
        className={`rounded-xl border p-5 ${VERDICT_BANNER_STYLES[verdict]}`}
        role="status"
      >
        <p className="text-lg font-semibold leading-snug">
          {formatVerdictLine(verdict, strongCount)}
        </p>
        <p className="mt-1 text-sm opacity-80">
          {totalCount === 0
            ? "No matching public posts found in the last 365 days."
            : unlocked
              ? `Showing ${totalCount} matching ${totalCount === 1 ? "post" : "posts"}.`
              : `Showing top ${results.length} of ${totalCount} matching ${totalCount === 1 ? "post" : "posts"}.`}
        </p>
      </div>

      {totalCount > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4">
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label="Filter by source"
          >
            {SOURCE_FILTER_OPTIONS.map((option) => {
              const active = sourceFilter === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setSourceFilter(option.value)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    active
                      ? "bg-gray-900 text-white"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-gray-700 select-none">
            <input
              type="checkbox"
              checked={highPainOnly}
              onChange={(event) => setHighPainOnly(event.target.checked)}
              className="h-4 w-4 rounded border-gray-300 text-gray-900 focus:ring-gray-900"
            />
            <span>Pain 4 to 5 only</span>
          </label>
        </div>
      ) : null}

      {filteredResults.length > 0 ? (
        <div className="space-y-4">
          {filteredResults.map((result) => (
            <ProofCard key={result.id} result={result} />
          ))}
        </div>
      ) : totalCount > 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center">
          <p className="text-sm text-gray-600">
            No visible results match these filters.
          </p>
          <button
            type="button"
            onClick={() => {
              setSourceFilter("all");
              setHighPainOnly(false);
            }}
            className="mt-3 rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-800 hover:bg-gray-50"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center space-y-3">
          <p className="text-sm text-gray-700">
            We did not find any matching complaints for these problem
            statements.
          </p>
          <Link
            href="/app/new"
            className="inline-block rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800"
          >
            Try a sharper problem statement
          </Link>
        </div>
      )}

      {!unlocked && lockedCount > 0 ? (
        <div className="rounded-xl border border-gray-200 bg-white p-6 text-center space-y-3">
          <h2 className="text-base font-semibold text-gray-900">
            {lockedCount} more {lockedCount === 1 ? "result" : "results"} ready
            to unlock
          </h2>
          <p className="text-sm text-gray-600">
            Use 1 credit to unlock all {totalCount} matching posts for this
            search.
          </p>
          {unlockError ? (
            <p className="text-sm text-red-600">{unlockError}</p>
          ) : null}
          <div className="pt-1">
            {creditBalance > 0 ? (
              <button
                type="button"
                onClick={handleUnlock}
                disabled={unlocking}
                className="rounded-lg bg-gray-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-800 disabled:opacity-60"
              >
                {unlocking ? "Unlocking..." : "Unlock all results"}
              </button>
            ) : (
              <Link
                href="/app/buy"
                className="inline-block rounded-lg bg-gray-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-800"
              >
                Unlock all results
              </Link>
            )}
          </div>
          {creditBalance === 0 ? (
            <p className="text-xs text-gray-500">
              You have 0 credits. Buy a credit pack to unlock full results.
            </p>
          ) : (
            <p className="text-xs text-gray-500">
              You have {creditBalance}{" "}
              {creditBalance === 1 ? "credit" : "credits"} available.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
