import type { Verdict } from "@/lib/db/types";
import type { Source } from "@/lib/fetchers/types";
import { formatVerdictLine, SOURCE_LABELS } from "@/lib/search-results";

export interface AnonymizableResult {
  source: Source;
  pain_score: number | null;
  quote: string | null;
  posted_at: string | null;
}

export interface AnonymizedQuoteSample {
  source: Source;
  sourceLabel: string;
  painScore: number;
  quote: string;
}

export interface AnonymizedVerdictReport {
  verdict: Verdict;
  verdictLine: string;
  strongCount: number;
  totalMatches: number;
  sourceBreakdown: Array<{ source: Source; label: string; count: number }>;
  painDistribution: Array<{ score: number; count: number }>;
  sampleQuotes: AnonymizedQuoteSample[];
  createdAt: string;
}

export function sanitizeAnonymizedQuote(raw: string): string {
  return raw
    .replace(/https?:\/\/\S+/gi, "[link]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted]")
    .replace(/(^|\s)@[a-zA-Z0-9_-]{2,}/g, "$1[user]")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildAnonymizedVerdictReport(
  search: {
    verdict: Verdict | null;
    strong_count: number;
    created_at: string;
  },
  results: ReadonlyArray<AnonymizableResult>
): AnonymizedVerdictReport {
  const verdict: Verdict = search.verdict ?? "rethink";
  const sourceCounts: Record<Source, number> = {
    hn: 0,
    github: 0,
    stackexchange: 0,
    web: 0,
  };
  const painCounts: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

  for (const r of results) {
    if (r.source in sourceCounts) {
      sourceCounts[r.source] += 1;
    }
    if (
      typeof r.pain_score === "number" &&
      r.pain_score >= 1 &&
      r.pain_score <= 5
    ) {
      painCounts[r.pain_score] = (painCounts[r.pain_score] ?? 0) + 1;
    }
  }

  const sampleQuotes = [...results]
    .filter(
      (r) =>
        typeof r.quote === "string" &&
        r.quote.trim().length > 0 &&
        typeof r.pain_score === "number"
    )
    .sort((a, b) => (b.pain_score ?? 0) - (a.pain_score ?? 0))
    .slice(0, 5)
    .map((r) => ({
      source: r.source,
      sourceLabel: SOURCE_LABELS[r.source] ?? r.source,
      painScore: r.pain_score as number,
      quote: sanitizeAnonymizedQuote(r.quote as string),
    }));

  const sourcesOrder: Source[] = ["hn", "github", "stackexchange", "web"];

  return {
    verdict,
    verdictLine: formatVerdictLine(verdict, search.strong_count),
    strongCount: search.strong_count,
    totalMatches: results.length,
    sourceBreakdown: sourcesOrder.map((source) => ({
      source,
      label: SOURCE_LABELS[source],
      count: sourceCounts[source],
    })),
    painDistribution: [5, 4, 3, 2, 1].map((score) => ({
      score,
      count: painCounts[score] ?? 0,
    })),
    sampleQuotes,
    createdAt: search.created_at,
  };
}
