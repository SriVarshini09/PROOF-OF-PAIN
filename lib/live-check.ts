import type { Candidate } from "@/lib/fetchers/types";

export const LIVE_CHECK_MAX_PHRASES = 6;
export const LIVE_CHECK_MAX_CANDIDATES = 20;
export const LIVE_CHECK_MAX_DRAFTS = 10;

export function selectLiveSearchPhrases(
  statements: ReadonlyArray<{ searchPhrases: string[] }>,
  maxPhrases: number = LIVE_CHECK_MAX_PHRASES
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const stmt of statements) {
    for (const raw of stmt.searchPhrases) {
      const cleaned = raw.trim();
      const key = cleaned.toLowerCase();
      if (!cleaned || seen.has(key)) continue;
      seen.add(key);
      result.push(cleaned);
      if (result.length >= maxPhrases) return result;
    }
  }

  return result;
}

export function dedupeAndCapCandidates(
  candidates: ReadonlyArray<Candidate>,
  maxCandidates: number = LIVE_CHECK_MAX_CANDIDATES
): Candidate[] {
  const seen = new Set<string>();
  const result: Candidate[] = [];

  for (const c of candidates) {
    const key = c.url.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    result.push(c);
    if (result.length >= maxCandidates) break;
  }

  return result;
}

export function resolveEffectiveProductText(input: {
  productText?: string | null;
  productUrl?: string | null;
  websiteText?: string | null;
}): string {
  const direct = input.productText?.trim() ?? "";
  if (direct.length >= 10) return direct;

  const site = input.websiteText?.trim() ?? "";
  if (site.length > 0) {
    const snippet = site.slice(0, 600);
    return input.productUrl
      ? `Product at ${input.productUrl}: ${snippet}`
      : snippet;
  }

  if (input.productUrl) {
    return `Product website: ${input.productUrl}`;
  }

  return direct;
}
