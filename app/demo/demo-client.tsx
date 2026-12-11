"use client";

import { AnimatePresence, MotionConfig, motion } from "framer-motion";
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
import {
  formatVerdictLine,
  isWithinDays,
  sortMatchingResults,
  SOURCE_LABELS,
} from "@/lib/search-results";
import {
  computeTrackerSummary,
  NOT_FIT_REASONS,
  TRACKER_STATUSES,
} from "@/lib/tracker/stats";

type SourceFilter = "all" | Source;

const SPRING_SNAPPY = { type: "spring" as const, stiffness: 380, damping: 30 };

const SOURCE_FILTER_OPTIONS: ReadonlyArray<{
  value: SourceFilter;
  label: string;
  activeBg: string;
}> = [
  { value: "all", label: "All", activeBg: "bg-[#161513]" },
  { value: "hn", label: SOURCE_LABELS.hn, activeBg: "bg-[#EA580C]" },
  { value: "github", label: SOURCE_LABELS.github, activeBg: "bg-[#2563EB]" },
  {
    value: "stackexchange",
    label: SOURCE_LABELS.stackexchange,
    activeBg: "bg-[#D97706]",
  },
  { value: "web", label: SOURCE_LABELS.web, activeBg: "bg-[#15803D]" },
];

const VERDICT_BANNER_STYLES: Record<Verdict, string> = {
  go: "border-[#15803D] bg-[#DCFCE7] text-[#161513]",
  maybe: "border-[#D97706] bg-[#FEF3C7] text-[#161513]",
  rethink: "border-[#E11D48] bg-[#FFE4E6] text-[#161513]",
};

const ACTIVE_STATUS_STYLES: Record<TrackerStatus, string> = {
  new: "border-[#161513] bg-[#161513] text-white",
  sent: "border-[#2563EB] bg-[#2563EB] text-white",
  replied: "border-[#15803D] bg-[#15803D] text-white",
  call_booked: "border-[#D97706] bg-[#D97706] text-white",
  paid: "border-[#166534] bg-[#166534] text-white",
  not_fit: "border-[#E11D48] bg-[#E11D48] text-white",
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
          className="font-mono text-xs font-semibold uppercase tracking-wide text-[#57534E]"
        >
          Message draft
        </label>
        <span
          className={`font-mono text-xs font-semibold ${
            isOverLimit ? "text-[#B45309]" : "text-[#78716C]"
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
        className="w-full rounded-xl border border-[#161513]/20 bg-[#FAF8F4] px-3 py-2 text-sm leading-relaxed text-[#161513] placeholder:text-[#78716C] focus:border-[#161513] focus:bg-white focus:outline-none"
      />

      {isOverLimit ? (
        <p className="text-xs font-medium text-[#B45309]">
          Short messages under {MAX_DRAFT_WORDS} words usually get more replies.
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={handleCopy}
            disabled={trimmedMessage.length === 0}
            className="inline-flex items-center rounded-lg border-2 border-[#161513] bg-[#161513] px-3 py-1.5 font-mono text-xs font-semibold text-white hover:bg-[#2E2C29] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {copied ? "Copied ✓" : "Copy"}
          </motion.button>

          {isModified ? (
            <button
              type="button"
              onClick={() => onChange(initialMessage)}
              className="inline-flex items-center rounded-lg border border-[#161513]/25 bg-white px-3 py-1.5 font-mono text-xs font-semibold text-[#161513] hover:bg-[#FAF8F4]"
            >
              Reset draft
            </button>
          ) : null}

          {copyError ? (
            <span className="text-xs font-medium text-[#B45309]">
              {copyError}
            </span>
          ) : null}
        </div>
      </div>

      <p className="text-xs text-[#78716C]">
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
        <span className="font-mono text-xs font-semibold uppercase tracking-wide text-[#57534E]">
          Outreach status
        </span>
        <span className="font-mono text-xs text-[#78716C]">
          Updates stats live
        </span>
      </div>

      <div
        className="flex flex-wrap items-center gap-1.5"
        role="group"
        aria-label="Outreach status"
      >
        {TRACKER_STATUSES.map((option) => {
          const isActive = entry.status === option.value;
          return (
            <motion.button
              key={option.value}
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={() => handleStatusClick(option.value)}
              aria-pressed={isActive}
              className={`rounded-full border px-3 py-1 font-mono text-xs font-semibold transition-colors ${
                isActive
                  ? ACTIVE_STATUS_STYLES[option.value]
                  : "border-[#161513]/20 bg-white text-[#161513] hover:border-[#161513]"
              }`}
            >
              {option.label}
            </motion.button>
          );
        })}
      </div>

      {entry.status === "not_fit" ? (
        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor={`demo-not-fit-${entry.result_id}`}
            className="text-xs font-medium text-[#57534E]"
          >
            Why not a fit?
          </label>
          <select
            id={`demo-not-fit-${entry.result_id}`}
            value={entry.not_fit_reason ?? ""}
            onChange={(event) => handleReasonChange(event.target.value)}
            className="rounded-lg border border-[#161513]/25 bg-white px-2.5 py-1.5 text-xs text-[#161513] focus:border-[#161513] focus:outline-none"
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
        className="w-full rounded-xl border border-[#161513]/20 bg-[#FAF8F4] px-3 py-1.5 text-sm text-[#161513] placeholder:text-[#78716C] focus:border-[#161513] focus:bg-white focus:outline-none"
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
  const [last30DaysOnly, setLast30DaysOnly] = useState(false);
  const [draftsByResultId, setDraftsByResultId] = useState<
    Record<string, string>
  >(sample.initialDrafts);
  const [trackerByResultId, setTrackerByResultId] = useState<
    Record<string, TrackerControlsEntry>
  >(sample.initialTracker);

  const filteredResults = useMemo(() => {
    const referenceMs = Date.parse(sample.generatedAt);
    const filtered = sample.results.filter((result) => {
      if (sourceFilter !== "all" && result.source !== sourceFilter) {
        return false;
      }
      if (highPainOnly && (result.pain_score ?? 0) < 4) {
        return false;
      }
      if (last30DaysOnly && !isWithinDays(result.posted_at, 30, referenceMs)) {
        return false;
      }
      return true;
    });
    return sortMatchingResults(filtered);
  }, [sample.generatedAt, sample.results, sourceFilter, highPainOnly, last30DaysOnly]);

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
    <MotionConfig reducedMotion="user">
      <div className="space-y-6">
        <section
          aria-label="Demo notice"
          className="flex flex-col gap-4 rounded-2xl border-2 border-[#161513] bg-[#FEF9C3] p-5 shadow-[4px_4px_0px_#161513] sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="space-y-1.5">
            <span className="inline-flex items-center rounded-full border border-[#161513] bg-white px-2.5 py-0.5 font-mono text-xs font-semibold text-[#161513]">
              Interactive demo · Sample data
            </span>
            <h1 className="font-serif text-2xl font-semibold tracking-tight text-[#161513] sm:text-3xl">
              Explore a real Proof of Pain report
            </h1>
            <p className="text-sm text-[#161513]/80">
              Filter complaints, edit drafts, and click outreach statuses below
              to watch the weekly goal and reply rates update live. Everything
              stays in your browser.
            </p>
          </div>

          <motion.div whileTap={{ scale: 0.97 }} className="shrink-0">
            <Link
              href="/app/new"
              className="inline-flex items-center justify-center rounded-xl border-2 border-[#161513] bg-[#E84D2B] px-4 py-2.5 text-sm font-semibold text-white shadow-[3px_3px_0px_#161513] transition-colors hover:bg-[#D44020]"
            >
              Start your own free check
            </Link>
          </motion.div>
        </section>

        <section
          aria-label="Sample product"
          className="space-y-4 rounded-2xl border-2 border-[#161513]/15 bg-white p-5 shadow-[3px_3px_0px_#161513]"
        >
          <div className="space-y-1">
            <p className="font-mono text-xs font-semibold uppercase tracking-wide text-[#57534E]">
              Sample product checked
            </p>
            <h2 className="font-serif text-lg font-semibold text-[#161513]">
              {sample.productName}
            </h2>
            <p className="text-sm leading-relaxed text-[#57534E]">
              {sample.productText}
            </p>
          </div>

          <div className="space-y-2 border-t border-[#161513]/10 pt-3">
            <p className="font-mono text-xs font-semibold uppercase tracking-wide text-[#57534E]">
              Problem statements searched
            </p>
            <ul className="space-y-1.5 text-sm text-[#161513]">
              {sample.problemStatements.map((statement, index) => (
                <li key={statement.id} className="flex items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#161513] bg-[#DBEAFE] font-mono text-xs font-bold text-[#1E40AF]">
                    {index + 1}
                  </span>
                  <span>{statement.text}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <div
          className={`rounded-2xl border-2 p-5 shadow-[3px_3px_0px_#161513] ${VERDICT_BANNER_STYLES[sample.verdict]}`}
          role="status"
        >
          <p className="font-serif text-xl font-semibold leading-snug">
            {formatVerdictLine(sample.verdict, sample.strongCount)}
          </p>
          <p className="mt-1 text-sm text-[#161513]/80">
            Showing {sample.results.length} matching public posts from the last
            90 days across Hacker News, GitHub, Stack Exchange, and the web.
          </p>
        </div>

        <WeeklyGoalBar
          weeklyStarted={trackerSummary.weeklyStarted}
          weeklyGoal={trackerSummary.weeklyGoal}
          counts={trackerSummary.counts}
        />

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[#161513]/15 bg-white p-4 shadow-[3px_3px_0px_#161513]">
          <div
            className="flex flex-wrap items-center gap-1.5"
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
                  className={`relative rounded-full px-3.5 py-1.5 font-mono text-xs font-semibold transition-colors ${
                    active
                      ? "text-white"
                      : "text-[#161513] hover:bg-[#FAF8F4]"
                  }`}
                >
                  {active ? (
                    <motion.span
                      layoutId="demo-source-pill"
                      transition={SPRING_SNAPPY}
                      className={`absolute inset-0 rounded-full ${option.activeBg}`}
                    />
                  ) : null}
                  <span className="relative z-10">{option.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={last30DaysOnly}
              onClick={() => setLast30DaysOnly((prev) => !prev)}
              className={`rounded-full border px-3 py-1.5 font-mono text-xs font-semibold transition-colors ${
                last30DaysOnly
                  ? "border-[#161513] bg-[#161513] text-white"
                  : "border-[#161513]/20 bg-[#FAF8F4] text-[#161513] hover:bg-white"
              }`}
            >
              Last 30 days
            </button>

            <label className="inline-flex cursor-pointer select-none items-center gap-2 rounded-full border border-[#161513]/20 bg-[#FAF8F4] px-3 py-1.5 font-mono text-xs font-semibold text-[#161513]">
              <input
                type="checkbox"
                checked={highPainOnly}
                onChange={(event) => setHighPainOnly(event.target.checked)}
                className="h-4 w-4 rounded border-[#161513] accent-[#E84D2B]"
              />
              <span>Pain 4 to 5 only</span>
            </label>
          </div>
        </div>

        {filteredResults.length > 0 ? (
          <div className="space-y-4">
            <AnimatePresence mode="popLayout">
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
                  <motion.div
                    key={result.id}
                    layout
                    initial={{ opacity: 0, y: 12, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.97 }}
                    transition={SPRING_SNAPPY}
                  >
                    <ProofCard result={result}>
                      <div className="space-y-4">
                        {initialDraft !== undefined &&
                        currentDraft !== undefined ? (
                          <DemoDraftEditor
                            resultId={result.id}
                            initialMessage={initialDraft}
                            message={currentDraft}
                            onChange={(next) =>
                              handleDraftChange(result.id, next)
                            }
                          />
                        ) : null}

                        <DemoTrackerPicker
                          entry={trackerEntry}
                          onChange={handleTrackerChange}
                        />
                      </div>
                    </ProofCard>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        ) : (
          <div className="rounded-2xl border-2 border-dashed border-[#161513]/25 bg-white p-8 text-center">
            <p className="text-sm text-[#57534E]">
              No sample results match these filters.
            </p>
            <button
              type="button"
              onClick={() => {
                setSourceFilter("all");
                setHighPainOnly(false);
                setLast30DaysOnly(false);
              }}
              className="mt-3 rounded-lg border-2 border-[#161513] bg-[#FEF3C7] px-3.5 py-1.5 font-mono text-xs font-semibold text-[#161513] hover:bg-[#FDE68A]"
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

        <section className="space-y-3 rounded-2xl border-2 border-[#161513] bg-[#161513] p-8 text-center text-[#FAF8F4] shadow-[5px_5px_0px_#E84D2B]">
          <h2 className="font-serif text-2xl font-semibold">
            Ready to test your own product idea?
          </h2>
          <p className="mx-auto max-w-lg text-sm text-[#D6D3D1]">
            Run a free check on public complaints from Hacker News, GitHub,
            Stack Exchange, and the web. No credit card needed to see your
            verdict and top 3 matches.
          </p>
          <div className="pt-2">
            <Link
              href="/app/new"
              className="inline-flex items-center rounded-xl border-2 border-[#FAF8F4] bg-[#E84D2B] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#D44020]"
            >
              Start your own free check
            </Link>
          </div>
        </section>
      </div>
    </MotionConfig>
  );
}
