"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { TrackerStatus, Verdict } from "@/lib/db/types";
import {
  formatResultsAsCsv,
  formatResultsAsMarkdown,
  type ExportableResult,
} from "@/lib/export";
import type { Source } from "@/lib/fetchers/types";
import {
  isWithinDays,
  sortMatchingResults,
  SOURCE_LABELS,
} from "@/lib/search-results";

interface EditableStatement {
  id: string;
  text: string;
  searchPhrases: string[];
}

interface LiveResult {
  id: string;
  source: Source;
  url: string;
  author_name: string | null;
  author_profile_url: string | null;
  posted_at: string | null;
  title: string | null;
  quote: string;
  pain_score: number;
  who: "person" | "company";
  company_name: string | null;
  reason: string;
}

interface LiveRunResponse {
  verdict: Verdict;
  verdictLine: string;
  strongCount: number;
  totalScanned: number;
  sourcesSearched: string[];
  results: LiveResult[];
  draftsByResultId: Record<string, string>;
}

const VERDICT_BANNER: Record<Verdict, string> = {
  go: "border-emerald-700 bg-emerald-50 text-emerald-950",
  maybe: "border-amber-700 bg-amber-50 text-amber-950",
  rethink: "border-red-700 bg-red-50 text-red-950",
};

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function LiveCheckClient({ initialUrl }: { initialUrl: string }) {
  const [productUrl, setProductUrl] = useState(initialUrl);
  const [productText, setProductText] = useState("");
  const [competitors, setCompetitors] = useState("");

  const [step, setStep] = useState<"input" | "problems" | "results">("input");
  const [loadingProblems, setLoadingProblems] = useState(false);
  const [runningSearch, setRunningSearch] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [effectiveText, setEffectiveText] = useState("");
  const [statements, setStatements] = useState<EditableStatement[]>([]);
  const [runData, setRunData] = useState<LiveRunResponse | null>(null);

  const [sourceFilter, setSourceFilter] = useState<"all" | Source>("all");
  const [highPainOnly, setHighPainOnly] = useState(false);
  const [last30DaysOnly, setLast30DaysOnly] = useState(false);
  const [referenceNowMs, setReferenceNowMs] = useState(() => Date.now());
  const [draftEdits, setDraftEdits] = useState<Record<string, string>>({});
  const [statuses, setStatuses] = useState<Record<string, TrackerStatus>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const autoTriggeredRef = useRef(false);

  async function generateStatements(urlValue: string, textValue: string, compValue: string) {
    setError(null);
    setLoadingProblems(true);
    try {
      const res = await fetch("/api/live-check/problems", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productUrl: urlValue.trim() || null,
          productText: textValue.trim() || null,
          competitors: compValue.trim() || null,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        effectiveProductText?: string;
        statements?: EditableStatement[];
        error?: string;
      };
      if (!res.ok || !data.statements) {
        setError(data.error ?? "Could not generate problem statements. Try again.");
        return;
      }
      setEffectiveText(data.effectiveProductText ?? textValue.trim());
      setStatements(data.statements);
      setStep("problems");
    } catch {
      setError("Network error while generating problem statements.");
    } finally {
      setLoadingProblems(false);
    }
  }

  useEffect(() => {
    if (initialUrl.trim() && !autoTriggeredRef.current) {
      autoTriggeredRef.current = true;
      void generateStatements(initialUrl, "", "");
    }
  }, [initialUrl]);

  async function handleInputSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await generateStatements(productUrl, productText, competitors);
  }

  async function handleRunSearch() {
    const valid = statements
      .map((s) => ({
        ...s,
        text: s.text.trim(),
        searchPhrases: s.searchPhrases.map((p) => p.trim()).filter(Boolean),
      }))
      .filter((s) => s.text.length > 0 && s.searchPhrases.length > 0);

    if (valid.length === 0) {
      setError("Keep at least one problem statement with a search phrase.");
      return;
    }

    setError(null);
    setRunningSearch(true);
    try {
      const res = await fetch("/api/live-check/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productText: effectiveText || productText.trim() || productUrl.trim(),
          statements: valid.slice(0, 5),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as LiveRunResponse & {
        error?: string;
      };
      if (!res.ok || !data.verdict) {
        setError(data.error ?? "Live check failed. Try again.");
        return;
      }
      setRunData(data);
      setDraftEdits(data.draftsByResultId ?? {});
      setStatuses({});
      setSourceFilter("all");
      setHighPainOnly(false);
      setLast30DaysOnly(false);
      setReferenceNowMs(Date.now());
      setStep("results");
    } catch {
      setError("Network error while searching public sources.");
    } finally {
      setRunningSearch(false);
    }
  }

  const filteredResults = useMemo(() => {
    if (!runData) return [];
    const filtered = runData.results.filter((r) => {
      if (sourceFilter !== "all" && r.source !== sourceFilter) return false;
      if (highPainOnly && r.pain_score < 4) return false;
      if (last30DaysOnly && !isWithinDays(r.posted_at, 30, referenceNowMs)) return false;
      return true;
    });
    return sortMatchingResults(filtered);
  }, [runData, sourceFilter, highPainOnly, last30DaysOnly, referenceNowMs]);

  const startedThisWeek = useMemo(() => {
    return Object.values(statuses).filter(
      (s) => s === "sent" || s === "replied" || s === "call_booked" || s === "paid"
    ).length;
  }, [statuses]);

  const exportRows: ExportableResult[] = useMemo(() => {
    if (!runData) return [];
    return runData.results.map((r) => ({
      source: r.source,
      painScore: r.pain_score,
      postedAt: r.posted_at,
      authorName: r.author_name,
      authorProfileUrl: r.author_profile_url,
      url: r.url,
      quote: r.quote,
      reason: r.reason,
      status: statuses[r.id] ?? "new",
      note: null,
      draft: draftEdits[r.id] ?? null,
    }));
  }, [runData, statuses, draftEdits]);

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border-2 border-[#161513] bg-[#FEF9C3] p-5 shadow-[4px_4px_0px_#161513]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex rounded-full border border-[#161513] bg-white px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase">
              Live check · No sign-in required
            </span>
            <h1 className="mt-2 font-serif text-2xl font-semibold text-[#161513] sm:text-3xl">
              Check your product against real public complaints
            </h1>
            <p className="mt-1 text-sm text-[#57534E]">
              Enter a website URL or describe your product. We search real public
              posts from the last 90 days, score pain honestly, and draft your
              first outreach messages.
            </p>
          </div>
          {step !== "input" ? (
            <button
              type="button"
              onClick={() => {
                setStep("input");
                setError(null);
              }}
              className="rounded-lg border-2 border-[#161513] bg-white px-3.5 py-2 text-xs font-semibold text-[#161513] hover:bg-[#FAF8F4]"
            >
              Start over
            </button>
          ) : null}
        </div>
      </div>

      {error ? (
        <p
          role="alert"
          className="rounded-xl border-2 border-red-700 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          {error}
        </p>
      ) : null}

      {/* STEP 1: INPUT */}
      {step === "input" ? (
        <form
          onSubmit={handleInputSubmit}
          className="space-y-5 rounded-2xl border-2 border-[#161513] bg-white p-6 shadow-[4px_4px_0px_#161513]"
        >
          <div>
            <label
              htmlFor="live-url"
              className="block text-sm font-semibold text-[#161513]"
            >
              Product website (optional)
            </label>
            <input
              id="live-url"
              type="text"
              inputMode="url"
              value={productUrl}
              onChange={(e) => setProductUrl(e.target.value)}
              placeholder="https://yourproduct.com"
              disabled={loadingProblems}
              className="mt-1.5 block w-full rounded-xl border-2 border-[#161513]/25 bg-[#FAF8F4] px-3.5 py-2.5 text-sm text-[#161513] focus:border-[#161513] focus:outline-none"
            />
            <p className="mt-1 text-xs text-[#57534E]">
              If provided, we read your homepage text automatically.
            </p>
          </div>

          <div>
            <label
              htmlFor="live-text"
              className="block text-sm font-semibold text-[#161513]"
            >
              Describe your product in 3 to 5 sentences (optional if URL given)
            </label>
            <textarea
              id="live-text"
              rows={5}
              value={productText}
              onChange={(e) => setProductText(e.target.value)}
              placeholder="Example: An order tracker for small bakeries that take custom orders over WhatsApp so staff stop losing orders in buried chat threads."
              disabled={loadingProblems}
              className="mt-1.5 block w-full rounded-xl border-2 border-[#161513]/25 bg-[#FAF8F4] px-3.5 py-2.5 text-sm text-[#161513] focus:border-[#161513] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="live-comp"
              className="block text-sm font-semibold text-[#161513]"
            >
              Competitors people complain about (optional, up to 3)
            </label>
            <input
              id="live-comp"
              type="text"
              value={competitors}
              onChange={(e) => setCompetitors(e.target.value)}
              placeholder="Example: Jira, Notion, Trello"
              disabled={loadingProblems}
              className="mt-1.5 block w-full rounded-xl border-2 border-[#161513]/25 bg-[#FAF8F4] px-3.5 py-2.5 text-sm text-[#161513] focus:border-[#161513] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loadingProblems}
            className="inline-flex items-center justify-center rounded-xl border-2 border-[#161513] bg-[#E84D2B] px-5 py-2.5 text-sm font-semibold text-white shadow-[3px_3px_0px_#161513] hover:bg-[#D44020] disabled:opacity-60"
          >
            {loadingProblems
              ? "Reading product & drafting problem statements..."
              : "Generate problem statements →"}
          </button>
        </form>
      ) : null}

      {/* STEP 2: APPROVE PROBLEM STATEMENTS */}
      {step === "problems" ? (
        <div className="space-y-5 rounded-2xl border-2 border-[#161513] bg-white p-6 shadow-[4px_4px_0px_#161513]">
          <div>
            <h2 className="font-serif text-xl font-semibold text-[#161513]">
              Review problem statements (max 5)
            </h2>
            <p className="mt-1 text-sm text-[#57534E]">
              Edit these into your customers&apos; plain words, then run the live
              public search.
            </p>
          </div>

          <div className="space-y-4">
            {statements.map((stmt, idx) => (
              <div
                key={stmt.id}
                className="space-y-2.5 rounded-xl border border-[#161513]/20 bg-[#FAF8F4] p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-[#57534E]">
                    Problem {idx + 1}
                  </span>
                  {statements.length > 1 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setStatements((prev) => prev.filter((s) => s.id !== stmt.id))
                      }
                      className="text-xs font-medium text-red-700 hover:underline"
                    >
                      Remove
                    </button>
                  ) : null}
                </div>
                <input
                  type="text"
                  value={stmt.text}
                  onChange={(e) =>
                    setStatements((prev) =>
                      prev.map((s) =>
                        s.id === stmt.id ? { ...s, text: e.target.value } : s
                      )
                    )
                  }
                  disabled={runningSearch}
                  className="block w-full rounded-lg border border-[#161513]/25 bg-white px-3 py-2 text-sm font-medium text-[#161513]"
                />
                <div>
                  <label className="block text-xs text-[#57534E]">
                    Search phrases (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={stmt.searchPhrases.join(", ")}
                    onChange={(e) =>
                      setStatements((prev) =>
                        prev.map((s) =>
                          s.id === stmt.id
                            ? {
                                ...s,
                                searchPhrases: e.target.value
                                  .split(",")
                                  .map((p) => p.trim()),
                              }
                            : s
                        )
                      )
                    }
                    disabled={runningSearch}
                    className="mt-1 block w-full rounded-lg border border-[#161513]/20 bg-white px-3 py-1.5 font-mono text-xs text-[#161513]"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            {statements.length < 5 ? (
              <button
                type="button"
                disabled={runningSearch}
                onClick={() =>
                  setStatements((prev) => [
                    ...prev,
                    {
                      id: `stmt-${Date.now()}`,
                      text: "",
                      searchPhrases: [""],
                    },
                  ])
                }
                className="rounded-lg border border-[#161513]/30 bg-white px-3.5 py-2 text-xs font-semibold text-[#161513] hover:bg-[#FAF8F4]"
              >
                + Add problem statement
              </button>
            ) : (
              <span />
            )}

            <button
              type="button"
              onClick={handleRunSearch}
              disabled={runningSearch}
              className="inline-flex items-center justify-center rounded-xl border-2 border-[#161513] bg-[#E84D2B] px-5 py-2.5 text-sm font-semibold text-white shadow-[3px_3px_0px_#161513] hover:bg-[#D44020] disabled:opacity-60"
            >
              {runningSearch
                ? "Searching public sources & scoring pain (takes ~20s)..."
                : "Find people with this problem →"}
            </button>
          </div>
        </div>
      ) : null}

      {/* STEP 3: LIVE RESULTS */}
      {step === "results" && runData ? (
        <div className="space-y-5">
          <div
            className={`rounded-2xl border-2 p-5 shadow-[4px_4px_0px_#161513] ${VERDICT_BANNER[runData.verdict]}`}
          >
            <p className="font-serif text-xl font-semibold sm:text-2xl">
              {runData.verdictLine}
            </p>
            <p className="mt-1 text-xs opacity-80">
              Scanned {runData.totalScanned} public posts across{" "}
              {runData.sourcesSearched.join(", ") || "public sources"} from the
              last 90 days.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-[#161513] bg-white p-4">
            <div className="text-sm font-semibold text-[#161513]">
              This week: {startedThisWeek} of 10 conversations started
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  triggerDownload(
                    "proof-of-pain-live.csv",
                    formatResultsAsCsv(exportRows),
                    "text/csv;charset=utf-8;"
                  )
                }
                className="rounded-lg border border-[#161513]/30 bg-[#FAF8F4] px-3 py-1.5 text-xs font-semibold text-[#161513] hover:bg-white"
              >
                Download CSV
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerDownload(
                    "proof-of-pain-live.md",
                    formatResultsAsMarkdown(
                      {
                        verdictLine: runData.verdictLine,
                        strongCount: runData.strongCount,
                      },
                      exportRows
                    ),
                    "text/markdown;charset=utf-8;"
                  )
                }
                className="rounded-lg border border-[#161513]/30 bg-[#FAF8F4] px-3 py-1.5 text-xs font-semibold text-[#161513] hover:bg-white"
              >
                Download Markdown
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(["all", "hn", "github", "stackexchange", "web"] as const).map(
                (src) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => setSourceFilter(src)}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                      sourceFilter === src
                        ? "border-[#161513] bg-[#161513] text-white"
                        : "border-[#161513]/25 bg-white text-[#57534E] hover:text-[#161513]"
                    }`}
                  >
                    {src === "all" ? "All sources" : SOURCE_LABELS[src]}
                  </button>
                )
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                aria-pressed={last30DaysOnly}
                onClick={() => setLast30DaysOnly((prev) => !prev)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                  last30DaysOnly
                    ? "border-[#161513] bg-[#161513] text-white"
                    : "border-[#161513]/25 bg-white text-[#57534E] hover:text-[#161513]"
                }`}
              >
                Last 30 days
              </button>
              <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#161513]">
                <input
                  type="checkbox"
                  checked={highPainOnly}
                  onChange={(e) => setHighPainOnly(e.target.checked)}
                />
                Pain 4 to 5 only
              </label>
            </div>
          </div>

          {filteredResults.length === 0 ? (
            <div className="rounded-2xl border-2 border-dashed border-[#161513]/30 bg-white p-8 text-center text-sm text-[#57534E]">
              No matching public complaints found for these filters. Try
              sharpening your problem statements.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredResults.map((result) => {
                const draftText = draftEdits[result.id];
                const currentStatus = statuses[result.id] ?? "new";
                return (
                  <article
                    key={result.id}
                    className="space-y-3 rounded-2xl border-2 border-[#161513] bg-white p-5 shadow-[3px_3px_0px_#161513]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-full border border-[#161513]/20 bg-[#FAF8F4] px-2.5 py-0.5 font-mono font-semibold text-[#161513]">
                          {SOURCE_LABELS[result.source]}
                        </span>
                        {result.author_name ? (
                          result.author_profile_url ? (
                            <a
                              href={result.author_profile_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="font-semibold text-[#161513] underline"
                            >
                              {result.author_name}
                            </a>
                          ) : (
                            <span className="font-semibold text-[#161513]">
                              {result.author_name}
                            </span>
                          )
                        ) : null}
                        {result.posted_at ? (
                          <span className="text-[#57534E]">
                            · {result.posted_at.slice(0, 10)}
                          </span>
                        ) : null}
                      </div>
                      <span className="rounded-md bg-emerald-100 px-2 py-0.5 font-mono font-semibold text-emerald-900">
                        Pain {result.pain_score}/5
                      </span>
                    </div>

                    <blockquote className="text-base font-semibold leading-snug text-[#161513] sm:text-lg">
                      “{result.quote}”
                    </blockquote>

                    <p className="text-sm text-[#57534E]">{result.reason}</p>

                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#161513]/10 pt-3 text-xs">
                      <a
                        href={result.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[#E84D2B] hover:underline"
                      >
                        See the original ↗
                      </a>
                      <label className="inline-flex items-center gap-2 font-semibold text-[#57534E]">
                        Status
                        <select
                          value={currentStatus}
                          onChange={(e) =>
                            setStatuses((prev) => ({
                              ...prev,
                              [result.id]: e.target.value as TrackerStatus,
                            }))
                          }
                          className="rounded-lg border border-[#161513]/30 bg-[#FAF8F4] px-2.5 py-1 text-xs font-semibold text-[#161513]"
                        >
                          <option value="new">New</option>
                          <option value="sent">Sent</option>
                          <option value="replied">Replied</option>
                          <option value="call_booked">Call booked</option>
                          <option value="paid">Paid</option>
                          <option value="not_fit">Not a fit</option>
                        </select>
                      </label>
                    </div>

                    {draftText !== undefined ? (
                      <div className="space-y-2 rounded-xl border border-dashed border-[#161513]/30 bg-[#FAF8F4] p-3.5">
                        <textarea
                          rows={3}
                          value={draftText}
                          onChange={(e) =>
                            setDraftEdits((prev) => ({
                              ...prev,
                              [result.id]: e.target.value,
                            }))
                          }
                          className="block w-full rounded-lg border border-[#161513]/20 bg-white p-2.5 text-sm text-[#161513]"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#57534E]">
                          <span>
                            Send this yourself, from your own account. Change it
                            so it sounds like you.
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              if (navigator.clipboard?.writeText) {
                                void navigator.clipboard.writeText(draftText);
                              }
                              setCopiedId(result.id);
                              setTimeout(() => setCopiedId(null), 1800);
                            }}
                            className="rounded-lg bg-[#161513] px-3 py-1 font-semibold text-white hover:bg-[#2E2C29]"
                          >
                            {copiedId === result.id ? "Copied" : "Copy draft"}
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
