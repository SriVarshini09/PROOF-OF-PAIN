import type { ResultRow, SearchStatus, Verdict } from "@/lib/db/types";
import type { Source } from "@/lib/fetchers/types";

export const FREE_PREVIEW_LIMIT = 3;

export const SOURCE_LABELS: Record<Source, string> = {
  hn: "Hacker News",
  github: "GitHub",
  stackexchange: "Stack Exchange",
  web: "Web",
};

export const STATUS_LABELS: Record<SearchStatus, string> = {
  draft: "Draft",
  running: "Running",
  done: "Complete",
  failed: "Failed",
};

export const VERDICT_BADGE_LABELS: Record<Verdict, string> = {
  go: "Go",
  maybe: "Maybe",
  rethink: "Rethink",
};

export function formatVerdictLine(verdict: Verdict, strongCount: number): string {
  switch (verdict) {
    case "go":
      return `Go: ${strongCount} people with strong proof. Start with these 10.`;
    case "maybe":
      return `Maybe: ${strongCount} people with strong proof. Worth testing, but sharpen your problem statement.`;
    case "rethink":
      return `Rethink: only ${strongCount} people with strong proof. Check your problem before you build more.`;
  }
}

export function sortMatchingResults<
  T extends Pick<ResultRow, "pain_score" | "posted_at">
>(results: ReadonlyArray<T>): T[] {
  return [...results].sort((a, b) => {
    const scoreA = a.pain_score ?? -1;
    const scoreB = b.pain_score ?? -1;
    if (scoreB !== scoreA) {
      return scoreB - scoreA;
    }

    const timeA = a.posted_at ? Date.parse(a.posted_at) : Number.NEGATIVE_INFINITY;
    const timeB = b.posted_at ? Date.parse(b.posted_at) : Number.NEGATIVE_INFINITY;
    const safeA = Number.isNaN(timeA) ? Number.NEGATIVE_INFINITY : timeA;
    const safeB = Number.isNaN(timeB) ? Number.NEGATIVE_INFINITY : timeB;
    return safeB - safeA;
  });
}

export function sliceVisibleResults<T>(
  sortedResults: ReadonlyArray<T>,
  unlocked: boolean,
  previewLimit: number = FREE_PREVIEW_LIMIT
): {
  visibleResults: T[];
  totalCount: number;
  lockedCount: number;
} {
  const totalCount = sortedResults.length;
  if (unlocked) {
    return {
      visibleResults: [...sortedResults],
      totalCount,
      lockedCount: 0,
    };
  }

  const visibleResults = sortedResults.slice(0, previewLimit);
  return {
    visibleResults,
    totalCount,
    lockedCount: Math.max(0, totalCount - visibleResults.length),
  };
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function isWithinDays(
  iso: string | null,
  days: number,
  nowMs: number = Date.now()
): boolean {
  if (!iso) {
    return false;
  }
  const postedMs = Date.parse(iso);
  if (Number.isNaN(postedMs) || Number.isNaN(nowMs)) {
    return false;
  }
  return postedMs >= nowMs - days * MS_PER_DAY;
}

export function formatShortDate(iso: string | null): string | null {
  if (!iso) {
    return null;
  }
  const timestamp = Date.parse(iso);
  if (Number.isNaN(timestamp)) {
    return null;
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(timestamp));
}

export function truncateSnippet(text: string, maxLength = 140): string {
  const clean = text.trim().replace(/\s+/g, " ");
  if (clean.length <= maxLength) {
    return clean;
  }
  return `${clean.slice(0, maxLength - 1).trimEnd()}…`;
}
