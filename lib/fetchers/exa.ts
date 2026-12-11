import {
  MAX_CANDIDATE_TEXT_LENGTH,
  trimCandidateText,
  type Candidate,
  type Fetcher,
} from "./types";
import { BLOCKED_DOMAINS, isBlockedHostname } from "./websearch";

export const EXA_SEARCH_URL = "https://api.exa.ai/search";
export const EXA_NUM_RESULTS = 15;
const MS_PER_DAY = 86_400_000;

export interface CreateExaFetcherOptions {
  fetchImpl?: typeof fetch;
  nowMs?: () => number;
  env?: Record<string, string | undefined>;
}

interface ExaSearchResult {
  url?: unknown;
  title?: unknown;
  author?: unknown;
  publishedDate?: unknown;
  text?: unknown;
  highlights?: unknown;
}

interface ExaSearchResponse {
  results?: unknown;
}

function parseAllowedHttpUrl(raw: unknown): URL | null {
  if (typeof raw !== "string") {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return null;
  }
  if (isBlockedHostname(parsed.hostname)) {
    return null;
  }
  return parsed;
}

function normalizeOptionalString(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function extractBodyText(item: ExaSearchResult): string {
  if (typeof item.text === "string") {
    const trimmed = item.text.trim();
    if (trimmed.length > 0) {
      return trimmed;
    }
  }
  if (Array.isArray(item.highlights)) {
    const joined = item.highlights
      .filter((h): h is string => typeof h === "string")
      .map((h) => h.trim())
      .filter((h) => h.length > 0)
      .join("\n");
    if (joined.length > 0) {
      return joined;
    }
  }
  return "";
}

export function createExaFetcher(
  options: CreateExaFetcherOptions = {}
): Fetcher {
  const fetchImpl = options.fetchImpl ?? fetch;
  const nowMs = options.nowMs ?? Date.now;

  function getEnv(): Record<string, string | undefined> {
    return options.env ?? process.env;
  }

  return {
    source: "web",

    enabled(): boolean {
      const env = getEnv();
      const apiKey = env.EXA_API_KEY?.trim();
      if (!apiKey) {
        return false;
      }
      const rawToggle = env.FETCHER_EXA_ENABLED;
      if (rawToggle !== undefined) {
        const normalized = rawToggle.trim().toLowerCase();
        if (normalized === "false" || normalized === "0") {
          return false;
        }
      }
      return true;
    },

    async search(queries: string[], sinceDays: number): Promise<Candidate[]> {
      const normalizedQueries = queries
        .map((q) => q.trim())
        .filter((q) => q.length > 0);
      if (normalizedQueries.length === 0) {
        return [];
      }

      const apiKey = getEnv().EXA_API_KEY?.trim();
      if (!apiKey) {
        return [];
      }

      const days =
        Number.isFinite(sinceDays) && sinceDays > 0 ? sinceDays : 30;
      const startPublishedDate = new Date(
        nowMs() - days * MS_PER_DAY
      ).toISOString();

      const seenUrls = new Set<string>();
      const candidates: Candidate[] = [];

      for (const query of normalizedQueries) {
        let response: Response;
        try {
          response = await fetchImpl(EXA_SEARCH_URL, {
            method: "POST",
            headers: {
              "x-api-key": apiKey,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              query,
              type: "auto",
              numResults: EXA_NUM_RESULTS,
              startPublishedDate,
              excludeDomains: [...BLOCKED_DOMAINS],
              contents: {
                text: { maxCharacters: MAX_CANDIDATE_TEXT_LENGTH },
              },
            }),
          });
        } catch (error) {
          console.warn(`[exa] Request failed for query "${query}":`, error);
          continue;
        }

        if (!response.ok) {
          console.warn(
            `[exa] Non-OK response (${response.status}) for query "${query}"`
          );
          continue;
        }

        let payload: ExaSearchResponse;
        try {
          payload = (await response.json()) as ExaSearchResponse;
        } catch (error) {
          console.warn(
            `[exa] Failed to parse JSON response for query "${query}":`,
            error
          );
          continue;
        }

        if (!payload || !Array.isArray(payload.results)) {
          console.warn(
            `[exa] Missing results array in response for query "${query}"`
          );
          continue;
        }

        for (const entry of payload.results) {
          if (entry === null || typeof entry !== "object") {
            continue;
          }
          const item = entry as ExaSearchResult;

          const rawUrl = typeof item.url === "string" ? item.url.trim() : "";
          const parsedUrl = parseAllowedHttpUrl(rawUrl);
          if (!parsedUrl) {
            continue;
          }

          const body = extractBodyText(item);
          if (!body) {
            continue;
          }

          const title = normalizeOptionalString(item.title);
          const combined = title ? `${title}\n\n${body}` : body;
          const text = trimCandidateText(combined);
          if (!text) {
            continue;
          }

          const dedupeKey = parsedUrl.href;
          if (seenUrls.has(dedupeKey)) {
            continue;
          }
          seenUrls.add(dedupeKey);

          candidates.push({
            source: "web",
            url: rawUrl,
            authorName: normalizeOptionalString(item.author),
            authorProfileUrl: null,
            postedAt: normalizeOptionalString(item.publishedDate),
            title,
            text,
          });
        }
      }

      return candidates;
    },
  };
}

export const exaFetcher: Fetcher = createExaFetcher();
