"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ProofCard } from "@/components/proof-card";
import type { TrackerControlsEntry } from "@/components/tracker-controls";
import { WeeklyGoalBar } from "@/components/weekly-goal-bar";
import { WhatWorkedSection } from "@/components/what-worked-section";
import type { NotFitReason, TrackerStatus, Verdict } from "@/lib/db/types";
import type { DemoSampleSearch } from "@/lib/demo/sample-search";
import { countWords, MAX_DRAFT_WORDS } from "@/lib/draft-words";
import type { Source } from "@/lib/fetchers/types";
import { formatVerdictLine, SOURCE_LABELS } from "@/lib/search-results";
import {
  computeTrackerSummary,
  NOT_FIT_REASONS,
  TRACKER_STATUSES,
} from "@/lib/tracker/stats";

type SourceFilter = "all" | Source;

const SOURCE_FILTER_OPTIONS: ReadonlyArray<{ value: SourceFilter; label: string }> = [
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

const ACTIVE_STATUS_STYLES: Record<TrackerStatus, string> = {
  new: "border-gray-900 bg-gray-900 text-white",
  sent: "border-blue-700 bg-blue-700 text-white",
  replied: "border-indigo-700 bg-indigo-700 text-white",
  call_booked: "border-amber-700 bg-amber-700 text-white",
  paid: "border-emerald-700 bg-emerald-700 text-white",
  not_fit: "border-red-700 bg-red-700 text-white",
};

interface DemoDraftEditorProps {
  resultId: string;
  initialMessage: string;
  message: string;
  onChange: (nextMessage: string) => void;
}

function DemoDraftEditor({
  resultId,
  initialMessage,
  message,
  onChange,
}: DemoDraftEditorProps) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const wordCount = countWords(message);
  const isOverLimit = wordCount > MAX_DRAFT_WORDS;
  const trimmedMessage = message.trim();
  const isModified = message !== initialMessage;

  async function handleCopy() {
    if (trimmedMessage.length === 0) {
      return;
    }

    setCopyError(null);
    try {
      await navigator.clipboard.writeText(trimmedMessage);
      setCopied(true);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch {
      setCopyError("Could not copy automatically. Select the text to copy it.");
    }
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor={`demo-draft-${resultId}`}
          className="text-xs font-semibold uppercase tracking-wide text-gray-500"
        >
          Message draft
        </label>
        <span
          className={`text-xs font-medium ${
            isOverLimit ? "text-amber-700" : "text-gray-500"
          }`}
        >
          {wordCount} / {MAX_DRAFT_WORDS} words
        </span>
      </div>

      <textarea
        id={`demo-draft-${resultId}`}
        value={message}
        onChange={(event) => {
          onChange(event.target.value);
          if (copyError) {
            setCopyError(null);
          }
        }}
        rows={4}
        className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm leading-relaxed text-gray-900 placeholder:text-gray-400 focus:border-gray-900 focus:outline-none"
      />

      {isOverLimit ? (
        <p className="text-xs text-amber-700">
          Short messages under {MAX_DRAFT_WORDS} words usually get more replies.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            disabled={trimmedMessage.length === 0}
            className="inline-flex items-center rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {copied ? "Copied" : "Copy"}
          </button>

          {isModified ? (
            <button
              type="button"
              onClick={() => onChange(initialMessage)}
              className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              Reset draft
            </button>
          ) : null}

          {copyError ? (
            <span className="text-xs font-medium text-amber-700">
              {copyError}
            </span>
          ) : null}
        </div>
      </div>

      <p className="text-xs text-gray-500">
        Send this yourself, from your own account. Edit it in this demo to test
        how it feels.
      </p>
    </div>
  );
}

interface DemoTrackerPickerProps {
  entry: TrackerControlsEntry;
  onChange: (nextEntry: TrackerControlsEntry) => void;
}

function DemoTrackerPicker({ entry, onChange }: DemoTrackerPickerProps) {
  function handleStatusClick(nextStatus: TrackerStatus) {
    if (nextStatus === entry.status) {
      return;
    }
    onChange({
      ...entry,
      status: nextStatus,
      not_fit_reason: nextStatus === "not_fit" ? entry.not_fit_reason : null,
      updated_at: new Date().toISOString(),
    });
  }

  function handleReasonChange(value: string) {
    const nextReason: NotFitReason | null = value
      ? (value as NotFitReason)
      : null;
    onChange({
      ...entry,
      not_fit_reason: nextReason,
      updated_at: new Date().toISOString(),
    });
  }

  function handleNoteChange(nextNote: string) {
    const trimmed = nextNote.trim();
    onChange({
      ...entry,
      note: trimmed.length > 0 ? nextNote : null,
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">
          Outreach status
        </span>
        <span className="text-xs text-gray-500">Updates stats live</span>
      </div>

      <div
        className="flex flex-wrap items-center gap-1.5"
        role="group"
        aria-label="Outreach status"
      >
        {TRACKER_STATUSES.map((option) => {
          const isActive = entry.status === option.value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => handleStatusClick(option.value)}
              aria-pressed={isActive}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                isActive
                  ? ACTIVE_STATUS_STYLES[option.value]
                  : "border-gray-200 bg-white text-gray-700 hover:bg-gray-100"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      {entry.status === "not_fit" ? (
        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor={`demo-not-fit-${entry.result_id}`}
            className="text-xs font-medium text-gray-600"
          >
            Why not a fit?
          </label>
          <select
            id={`demo-not-fit-${entry.result_id}`}
            value={entry.not_fit_reason ?? ""}
            onChange={(event) => handleReasonChange(event.target.value)}
            className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-900 focus:border-gray-900 focus:outline-none"
          >
            <option value="">Select reason (optional)</option>
            {NOT_FIT_REASONS.map((reason) => (
              <option key={reason.value} value={reason.value}>
                {reason.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <input
        type="text"
        value={entry.note ?? ""}
        onChange={(event) => handleNoteChange(event.target.value)}
        placeholder="Add a short note (optional)"
        maxLength={2000}
        aria-label="Conversation note"
        className="w-full rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-gray-900 focus:outline-none"
      />
    </div>
  );
}

export interface DemoClientProps {
  sample: DemoSampleSearch;
}

export function DemoClient({ sample }: DemoClientProps) {
  const router = useRouter();
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>("all");
  const [highPainOnly, setHighPainOnly] = useState(false);
  const [draftsByResultId, setDraftsByResultId] = useState<
    Record<string, string>
  >(sample.initialDrafts);
  const [trackerByResultId, setTrackerByResultId] = useState<
    Record<string, TrackerControlsEntry>
  >(sample.initialTracker);

  const filteredResults = useMemo(() => {
    return sample.results.filter((result) => {
      if (sourceFilter !== "all" && result.source !== sourceFilter) {
        return false;
      }
      if (highPainOnly && (result.pain_score ?? 0) < 4) {
        return false;
      }
      return true;
    });
  }, [sample.results, sourceFilter, highPainOnly]);

  const trackerEntries = useMemo(
    () => Object.values(trackerByResultId),
    [trackerByResultId]
  );

  const trackerSummary = useMemo(
    () => computeTrackerSummary(trackerEntries, new Date(sample.generatedAt)),
    [trackerEntries, sample.generatedAt]
  );

  function handleDraftChange(resultId: string, nextMessage: string) {
    setDraftsByResultId((prev) => ({
      ...prev,
      [resultId]: nextMessage,
    }));
  }

  function handleTrackerChange(entry: TrackerControlsEntry) {
    setTrackerByResultId((prev) => ({
      ...prev,
      [entry.result_id]: entry,
    }));
  }

  return (
    <div className="space-y-6">
      <section
        aria-label="Demo notice"
        className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="space-y-1">
          <span className="inline-flex items-center rounded-full border border-gray-200 bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700">
            Interactive demo · Sample data
          </span>
          <h1 className="text-xl font-semibold tracking-tight text-gray-900 sm:text-2xl">
            Explore a real Proof of Pain report
          </h1>
          <p className="text-sm text-gray-600">
            Filter complaints, edit drafts, and click outreach statuses below to
            watch the weekly goal and reply rates update live. Everything stays
            in your browser.
          </p>
        </div>

        <Link
          href="/app/new"
          className="inline-flex shrink-0 items-center justify-center rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-gray-800"
        >
          Start your own free check
        </Link>
      </section>

      <section
        aria-label="Sample product"
        className="rounded-xl border border-gray-200 bg-white p-5 shadow-xs space-y-4"
      >
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Sample product checked
          </p>
          <h2 className="text-base font-semibold text-gray-900">
            {sample.productName}
          </h2>
          <p className="text-sm leading-relaxed text-gray-600">
            {sample.productText}
          </p>
        </div>

        <div className="space-y-2 border-t border-gray-100 pt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Problem statements searched
          </p>
          <ul className="space-y-1.5 text-sm text-gray-700">
            {sample.problemStatements.map((statement, index) => (
              <li key={statement.id} className="flex items-start gap-2">
                <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gray-100 text-xs font-medium text-gray-700">
                  {index + 1}
                </span>
                <span>{statement.text}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div
        className={`rounded-xl border p-5 ${VERDICT_BANNER_STYLES[sample.verdict]}`}
        role="status"
      >
        <p className="text-lg font-semibold leading-snug">
          {formatVerdictLine(sample.verdict, sample.strongCount)}
        </p>
        <p className="mt-1 text-sm opacity-80">
          Showing {sample.results.length} matching public posts from the last 90
          days across Hacker News, GitHub, Stack Exchange, and the web.
        </p>
      </div>

      <WeeklyGoalBar
        weeklyStarted={trackerSummary.weeklyStarted}
        weeklyGoal={trackerSummary.weeklyGoal}
        counts={trackerSummary.counts}
      />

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

      {filteredResults.length > 0 ? (
        <div className="space-y-4">
          {filteredResults.map((result) => {
            const initialDraft = sample.initialDrafts[result.id];
            const currentDraft = draftsByResultId[result.id];
            const trackerEntry: TrackerControlsEntry = trackerByResultId[
              result.id
            ] ?? {
              result_id: result.id,
              status: "new",
              not_fit_reason: null,
              note: null,
              updated_at: new Date().toISOString(),
            };

            return (
              <ProofCard key={result.id} result={result}>
                <div className="space-y-4">
                  {initialDraft !== undefined && currentDraft !== undefined ? (
                    <DemoDraftEditor
                      resultId={result.id}
                      initialMessage={initialDraft}
                      message={currentDraft}
                      onChange={(next) => handleDraftChange(result.id, next)}
                    />
                  ) : null}

                  <DemoTrackerPicker
                    entry={trackerEntry}
                    onChange={handleTrackerChange}
                  />
                </div>
              </ProofCard>
            );
          })}
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white p-8 text-center">
          <p className="text-sm text-gray-600">
            No sample results match these filters.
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
      )}

      <WhatWorkedSection
        searchId={sample.searchId}
        problemStatements={sample.problemStatements}
        results={sample.results}
        trackerEntries={trackerEntries}
        onSearchAgain={() => router.push("/app/new")}
      />

      <section className="rounded-xl border border-gray-200 bg-white p-6 text-center space-y-3">
        <h2 className="text-base font-semibold text-gray-900">
          Ready to test your own product idea?
        </h2>
        <p className="mx-auto max-w-lg text-sm text-gray-600">
          Run a free check on public complaints from Hacker News, GitHub, Stack
          Exchange, and the web. No credit card needed to see your verdict and
          top 3 matches.
        </p>
        <div className="pt-1">
          <Link
            href="/app/new"
            className="inline-flex items-center rounded-lg bg-gray-900 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-gray-800"
          >
            Start your own free check
          </Link>
        </div>
      </section>
    </div>
  );
}
