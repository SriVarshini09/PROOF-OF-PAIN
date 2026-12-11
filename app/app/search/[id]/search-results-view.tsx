"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { DraftPanel } from "@/components/draft-panel";
import { ExportButtons } from "@/components/export-buttons";
import { ProofCard, type ProofCardResult } from "@/components/proof-card";
import {
  TrackerControls,
  type TrackerControlsEntry,
} from "@/components/tracker-controls";
import { WeeklyGoalBar } from "@/components/weekly-goal-bar";
import { CallPrepCard } from "@/components/call-prep-card";
import { FounderVoicePanel } from "@/components/founder-voice-panel";
import { ShareVerdictPanel } from "@/components/share-verdict-panel";
import { VocCopyAndExport } from "@/components/voc-copy-and-export";
import { WeeklyAlertToggle } from "@/components/weekly-alert-toggle";
import { WhatWorkedSection } from "@/components/what-worked-section";
import type { Verdict } from "@/lib/db/types";
import type { ExportableProofRow } from "@/lib/export/format";
import type { Source } from "@/lib/fetchers/types";
import {
  formatVerdictLine,
  isWithinDays,
  sortMatchingResults,
  SOURCE_LABELS,
} from "@/lib/search-results";
import { computeTrackerSummary } from "@/lib/tracker/stats";
import { isStrongResult } from "@/lib/verdict";

export interface SearchResultItem extends ProofCardResult {
  problem_statement_id: string | null;
}

export interface SearchResultsViewProps {
  searchId: string;
  verdict: Verdict;
  strongCount: number;
  unlocked: boolean;
  results: SearchResultItem[];
  totalCount: number;
  lockedCount: number;
  creditBalance: number;
  initialDrafts: Record<string, string>;
  initialTracker: Record<string, TrackerControlsEntry>;
  problemStatements: Array<{ id: string; text: string }>;
  initialWeeklyAlertEnabled?: boolean;
  lastAlertCheckedAt?: string | null;
  lastAlertNewCount?: number;
  initialVoiceSample?: string | null;
  initialShareToken?: string | null;
}

type SourceFilter = "all" | Source;

const MAX_DRAFTS_PER_SEARCH = 20;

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
  initialDrafts,
  initialTracker,
  problemStatements,
  initialWeeklyAlertEnabled = false,
  lastAlertCheckedAt = null,
  lastAlertNewCount = 0,
  initialVoiceSample = null,
  initialShareToken = null,
}: SearchResultsViewProps) {
  const router = useRouter();
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [highPainOnly, setHighPainOnly] = useState(false);
  const [last30DaysOnly, setLast30DaysOnly] = useState(false);
  const [referenceNowMs] = useState(() => Date.now());
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [draftsByResultId, setDraftsByResultId] =
    useState<Record<string, string>>(initialDrafts);
  const [trackerByResultId, setTrackerByResultId] =
    useState<Record<string, TrackerControlsEntry>>(initialTracker);
  const [generatingDrafts, setGeneratingDrafts] = useState(false);
  const [draftsError, setDraftsError] = useState<string | null>(null);

  const trackerSummary = useMemo(() => {
    const entries = results.map((item) => {
      const existing = trackerByResultId[item.id];
      return existing
        ? { status: existing.status, updated_at: existing.updated_at }
        : { status: "new" as const, updated_at: "" };
    });
    return computeTrackerSummary(entries);
  }, [results, trackerByResultId]);

  const missingStrongDraftsCount = useMemo(() => {
    if (!unlocked) {
      return 0;
    }
    const topStrong = results
      .filter((item) =>
        isStrongResult({
          is_match: true,
          pain_score: item.pain_score,
          posted_at: item.posted_at,
        })
      )
      .slice(0, MAX_DRAFTS_PER_SEARCH);

    return topStrong.filter((item) => !draftsByResultId[item.id]).length;
  }, [draftsByResultId, results, unlocked]);

  const filteredResults = useMemo(() => {
    const filtered = results.filter((item) => {
      if (sourceFilter !== "all" && item.source !== sourceFilter) {
        return false;
      }
      if (highPainOnly && (item.pain_score === null || item.pain_score < 4)) {
        return false;
      }
      if (last30DaysOnly && !isWithinDays(item.posted_at, 30, referenceNowMs)) {
        return false;
      }
      return true;
    });
    return sortMatchingResults(filtered);
  }, [highPainOnly, last30DaysOnly, referenceNowMs, results, sourceFilter]);

  const exportRows = useMemo<ExportableProofRow[]>(() => {
    return filteredResults.map((item) => {
      const entry = trackerByResultId[item.id];
      return {
        source: item.source,
        authorName: item.author_name,
        authorProfileUrl: item.author_profile_url,
        companyName: item.company_name,
        postedAt: item.posted_at,
        painScore: item.pain_score,
        quote: item.quote,
        reason: item.reason,
        url: item.url,
        draftMessage: draftsByResultId[item.id] ?? null,
        trackerStatus: entry?.status ?? null,
        notFitReason: entry?.not_fit_reason ?? null,
        trackerNote: entry?.note ?? null,
      };
    });
  }, [draftsByResultId, filteredResults, trackerByResultId]);

  function handleTrackerChange(entry: TrackerControlsEntry) {
    setTrackerByResultId((prev) => ({
      ...prev,
      [entry.result_id]: entry,
    }));
  }

  async function handleGenerateDrafts() {
    if (generatingDrafts) {
      return;
    }
    setGeneratingDrafts(true);
    setDraftsError(null);

    try {
      const response = await fetch(`/api/searches/${searchId}/drafts`, {
        method: "POST",
      });

      const body = (await response.json().catch(() => null)) as {
        drafts?: Array<{ resultId: string; message: string }>;
        error?: string;
      } | null;

      if (!response.ok) {
        setDraftsError(
          body?.error ?? "Could not generate drafts right now. Try again."
        );
        return;
      }

      if (Array.isArray(body?.drafts) && body.drafts.length > 0) {
        setDraftsByResultId((prev) => {
          const next = { ...prev };
          for (const draft of body.drafts ?? []) {
            next[draft.resultId] = draft.message;
          }
          return next;
        });
      }

      router.refresh();
    } catch {
      setDraftsError("Network error while generating drafts. Try again.");
    } finally {
      setGeneratingDrafts(false);
    }
  }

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
            ? "No matching public posts found in the last 90 days."
            : unlocked
              ? `Showing ${totalCount} matching ${totalCount === 1 ? "post" : "posts"}.`
              : `Showing top ${results.length} of ${totalCount} matching ${totalCount === 1 ? "post" : "posts"}.`}
        </p>
      </div>

      {results.length > 0 ? (
        <WeeklyGoalBar
          weeklyStarted={trackerSummary.weeklyStarted}
          weeklyGoal={trackerSummary.weeklyGoal}
          counts={trackerSummary.counts}
        />
      ) : null}

      {unlocked && missingStrongDraftsCount > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4">
          <div className="space-y-0.5">
            <p className="text-sm font-medium text-gray-900">
              Outreach drafts ready to generate
            </p>
            <p className="text-xs text-gray-600">
              {missingStrongDraftsCount}{" "}
              {missingStrongDraftsCount === 1
                ? "strong match does"
                : "strong matches do"}{" "}
              not have a draft yet.
            </p>
            {draftsError ? (
              <p className="text-xs text-red-600" role="alert">
                {draftsError}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={handleGenerateDrafts}
            disabled={generatingDrafts}
            className="rounded-lg bg-gray-900 px-4 py-2 text-xs font-medium text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {generatingDrafts ? "Generating drafts..." : "Generate drafts"}
          </button>
        </div>
      ) : null}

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

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              aria-pressed={last30DaysOnly}
              onClick={() => setLast30DaysOnly((prev) => !prev)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                last30DaysOnly
                  ? "bg-gray-900 text-white"
                  : "bg-gray-100 text-gray-700 hover:bg-gray-200"
              }`}
            >
              Last 30 days
            </button>

            <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-gray-700 select-none">
              <input
                type="checkbox"
                checked={highPainOnly}
                onChange={(event) => setHighPainOnly(event.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-gray-900 focus:ring-gray-900"
              />
              <span>Pain 4 to 5 only</span>
            </label>

            {unlocked ? (
              <ExportButtons
                rows={exportRows}
                filenamePrefix={`proof-of-pain-search-${searchId}`}
                meta={{
                  title: "Proof of Pain — Search Results",
                  verdictLine: formatVerdictLine(verdict, strongCount),
                }}
              />
            ) : null}
          </div>
        </div>
      ) : null}

      {filteredResults.length > 0 ? (
        <div className="space-y-4">
          {filteredResults.map((result) => {
            const draftMessage = draftsByResultId[result.id];
            const trackerEntry = trackerByResultId[result.id];

            return (
              <ProofCard key={result.id} result={result}>
                <div className="space-y-4">
                  {draftMessage ? (
                    <DraftPanel
                      resultId={result.id}
                      initialMessage={draftMessage}
                    />
                  ) : null}
                  <TrackerControls
                    resultId={result.id}
                    initialStatus={trackerEntry?.status ?? "new"}
                    initialNotFitReason={trackerEntry?.not_fit_reason ?? null}
                    initialNote={trackerEntry?.note ?? null}
                    onChange={handleTrackerChange}
                  />
                  {unlocked &&
                  (trackerEntry?.status === "replied" ||
                    trackerEntry?.status === "call_booked") ? (
                    <CallPrepCard resultId={result.id} />
                  ) : null}
                </div>
              </ProofCard>
            );
          })}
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
              setLast30DaysOnly(false);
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

      <ShareVerdictPanel
        searchId={searchId}
        initialShareToken={initialShareToken}
      />

      {unlocked ? (
        <FounderVoicePanel
          searchId={searchId}
          initialVoiceSample={initialVoiceSample}
          onDraftsUpdated={(nextDrafts) =>
            setDraftsByResultId((prev) => ({ ...prev, ...nextDrafts }))
          }
        />
      ) : null}

      {unlocked ? (
        <WeeklyAlertToggle
          searchId={searchId}
          initialEnabled={initialWeeklyAlertEnabled}
          lastCheckedAt={lastAlertCheckedAt}
          lastNewCount={lastAlertNewCount}
        />
      ) : null}

      {unlocked && results.length > 0 ? (
        <VocCopyAndExport
          searchId={searchId}
          verdictLine={formatVerdictLine(verdict, strongCount)}
          strongCount={strongCount}
          exportRows={results.map((item) => {
            const entry = trackerByResultId[item.id];
            return {
              source: item.source,
              painScore: item.pain_score,
              postedAt: item.posted_at,
              authorName: item.author_name,
              authorProfileUrl: item.author_profile_url,
              url: item.url,
              quote: item.quote,
              reason: item.reason,
              status: entry?.status ?? "new",
              note: entry?.note ?? null,
              draft: draftsByResultId[item.id] ?? null,
            };
          })}
        />
      ) : null}

      {results.length > 0 ? (
        <WhatWorkedSection
          searchId={searchId}
          problemStatements={problemStatements}
          results={results}
          trackerEntries={Object.values(trackerByResultId)}
        />
      ) : null}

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
