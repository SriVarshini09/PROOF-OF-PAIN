import {
  BLOCKED_PROXY_EXACT_OR_ROOT_DOMAINS,
  BLOCKED_SOCIAL_ROOT_DOMAINS,
  assertAllowedSourceUrl,
} from "@/lib/compliance/domainGuard";
import { getEnv } from "@/lib/env";
import {
  DEFAULT_SINCE_DAYS,
  buildQueryPhrases,
  canonicalizeUrl,
  fetchWithTimeout,
  isIngestionUrlAllowed,
  type ConnectorFetchOptions,
  type ConnectorQuery,
  type ConnectorResult,
  type RawCandidate,
  type SourceConnector,
} from "./types";

const EXA_SEARCH_ENDPOINT = "https://api.exa.ai/search";
const TAVILY_SEARCH_ENDPOINT = "https://api.tavily.com/search";

export const CURATED_DISCUSSION_DOMAINS = [
  "news.ycombinator.com",
  "github.com",
  "stackoverflow.com",
  "serverfault.com",
  "superuser.com",
  "dev.to",
  "lobste.rs",
  "indiehackers.com",
  "producthunt.com",
] as const;

const EXCLUDED_DOMAINS = [...BLOCKED_SOCIAL_ROOT_DOMAINS, ...BLOCKED_PROXY_EXACT_OR_ROOT_DOMAINS];

interface ExaSearchResultItem {
  url?: string;
  title?: string;
  text?: string;
  highlights?: string[];
  author?: string | null;
  publishedDate?: string | null;
  score?: number;
}

interface ExaSearchResponse {
  results?: ExaSearchResultItem[];
}

interface TavilyResultItem {
  url?: string;
  title?: string;
  content?: string;
  raw_content?: string;
  published_date?: string | null;
  score?: number;
}

interface TavilySearchResponse {
  results?: TavilyResultItem[];
}

function validateCuratedDomainsAtRequestLayer(): string[] {
  const valid: string[] = [];
  for (const domain of CURATED_DISCUSSION_DOMAINS) {
    assertAllowedSourceUrl(`https://${domain}`, "request");
    valid.push(domain);
  }
  return valid;
}

function normalizePublishedDate(value: string | null | undefined, fallbackIso: string): string {
  if (!value) {
    return fallbackIso;
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return fallbackIso;
  }
  return parsed.toISOString();
}

async function queryExa(
  apiKey: string,
  phrase: string,
  problemStatementId: string | null,
  startPublishedDate: string,
  numResults: number,
  options?: ConnectorFetchOptions,
  includeDomains?: string[]
): Promise<RawCandidate[]> {
  const body: Record<string, unknown> = {
    query: phrase,
    type: "neural",
    useAutoprompt: true,
    numResults,
    startPublishedDate,
    excludeDomains: EXCLUDED_DOMAINS,
    contents: {
      text: { maxCharacters: 2400 },
      highlights: { numSentences: 3 },
    },
  };

  if (includeDomains && includeDomains.length > 0) {
    body.includeDomains = includeDomains;
  }

  const response = await fetchWithTimeout(
    EXA_SEARCH_ENDPOINT,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
      },
      body: JSON.stringify(body),
    },
    options
  );

  if (!response.ok) {
    throw new Error(`Exa HTTP ${response.status}`);
  }

  const data = (await response.json()) as ExaSearchResponse;
  const fallbackIso = (options?.env ? new Date() : new Date()).toISOString();
  const candidates: RawCandidate[] = [];

  for (const item of data.results ?? []) {
    if (!item.url || !isIngestionUrlAllowed(item.url)) {
      continue;
    }

    const excerpt = (item.text ?? item.highlights?.join(" ") ?? "").trim();
    if (!excerpt) {
      continue;
    }

    const canonicalUrl = canonicalizeUrl(item.url);
    candidates.push({
      source: "exa",
      url: item.url,
      canonicalUrl,
      title: (item.title ?? "").trim() || canonicalUrl,
      excerpt,
      authorHandle: item.author?.trim() || null,
      authorPublicLink: null,
      publishedAt: normalizePublishedDate(item.publishedDate, fallbackIso),
      problemStatementId,
      isReplyFriendlyThread: true,
      isLockedOrArchivedThread: false,
      engagementScore: typeof item.score === "number" ? Math.round(item.score * 100) : 0,
    });
  }

  return candidates;
}

async function queryTavily(
  apiKey: string,
  phrase: string,
  problemStatementId: string | null,
  sinceDays: number,
  maxResults: number,
  options?: ConnectorFetchOptions
): Promise<RawCandidate[]> {
  const response = await fetchWithTimeout(
    TAVILY_SEARCH_ENDPOINT,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        api_key: apiKey,
        query: phrase,
        search_depth: "advanced",
        max_results: maxResults,
        days: sinceDays,
        exclude_domains: EXCLUDED_DOMAINS,
        include_raw_content: false,
      }),
    },
    options
  );

  if (!response.ok) {
    throw new Error(`Tavily HTTP ${response.status}`);
  }

  const data = (await response.json()) as TavilySearchResponse;
  const fallbackIso = new Date().toISOString();
  const candidates: RawCandidate[] = [];

  for (const item of data.results ?? []) {
    if (!item.url || !isIngestionUrlAllowed(item.url)) {
      continue;
    }

    const excerpt = (item.content ?? item.raw_content ?? "").trim();
    if (!excerpt) {
      continue;
    }

    const canonicalUrl = canonicalizeUrl(item.url);
    candidates.push({
      source: "tavily",
      url: item.url,
      canonicalUrl,
      title: (item.title ?? "").trim() || canonicalUrl,
      excerpt,
      authorHandle: null,
      authorPublicLink: null,
      publishedAt: normalizePublishedDate(item.published_date, fallbackIso),
      problemStatementId,
      isReplyFriendlyThread: true,
      isLockedOrArchivedThread: false,
      engagementScore: typeof item.score === "number" ? Math.round(item.score * 100) : 0,
    });
  }

  return candidates;
}

export class ExaTavilyConnector implements SourceConnector {
  public readonly name = "exa";

  public async fetch(
    query: ConnectorQuery,
    options?: ConnectorFetchOptions
  ): Promise<ConnectorResult> {
    const startedAt = Date.now();
    const env = { ...getEnv(), ...(options?.env ?? {}) };
    const phrases = buildQueryPhrases(query, 5);
    const sinceDays = query.sinceDays ?? DEFAULT_SINCE_DAYS;
    const now = query.now ?? new Date();
    const cutoffIso = new Date(now.getTime() - sinceDays * 24 * 60 * 60 * 1000).toISOString();
    const maxPerQuery = query.maxResultsPerQuery ?? 10;

    if (phrases.length === 0) {
      return {
        source: "exa",
        candidates: [],
        health: {
          source: "exa",
          status: "skipped",
          fetchedCount: 0,
          latencyMs: Date.now() - startedAt,
          error: "No search phrases provided",
        },
      };
    }

    const curatedDomains = validateCuratedDomainsAtRequestLayer();
    let exaError: string | undefined;

    if (env.EXA_API_KEY) {
      try {
        const requests: Array<Promise<RawCandidate[]>> = [];
        for (const { phrase, problemStatementId } of phrases) {
          requests.push(
            queryExa(
              env.EXA_API_KEY,
              phrase,
              problemStatementId,
              cutoffIso,
              Math.ceil(maxPerQuery / 2),
              options,
              curatedDomains
            )
          );
          requests.push(
            queryExa(
              env.EXA_API_KEY,
              phrase,
              problemStatementId,
              cutoffIso,
              Math.ceil(maxPerQuery / 2),
              options
            )
          );
        }

        const settled = await Promise.allSettled(requests);
        const candidates: RawCandidate[] = [];
        let failures = 0;

        for (const result of settled) {
          if (result.status === "fulfilled") {
            candidates.push(...result.value);
          } else {
            failures += 1;
            exaError =
              result.reason instanceof Error ? result.reason.message : String(result.reason);
          }
        }

        if (failures < settled.length) {
          return {
            source: "exa",
            candidates,
            health: {
              source: "exa",
              status: failures === 0 ? "ok" : "degraded",
              fetchedCount: candidates.length,
              latencyMs: Date.now() - startedAt,
              ...(failures > 0 && exaError ? { error: exaError } : {}),
            },
          };
        }
      } catch (err) {
        exaError = err instanceof Error ? err.message : String(err);
      }
    } else {
      exaError = "EXA_API_KEY not configured";
    }

    // Automatic fallback to Tavily when Exa fails, times out, or is unconfigured
    const fallbackStartedAt = Date.now();
    if (!env.TAVILY_API_KEY) {
      const exaStatus = env.EXA_API_KEY ? "failed" : "skipped";
      return {
        source: "exa",
        candidates: [],
        health: {
          source: "exa",
          status: exaStatus,
          fetchedCount: 0,
          latencyMs: Date.now() - startedAt,
          error: exaError,
        },
        fallbackHealth: {
          source: "fallback",
          status: "skipped",
          fetchedCount: 0,
          latencyMs: 0,
          error: "TAVILY_API_KEY not configured",
        },
      };
    }

    try {
      const settled = await Promise.allSettled(
        phrases.map(({ phrase, problemStatementId }) =>
          queryTavily(
            env.TAVILY_API_KEY!,
            phrase,
            problemStatementId,
            sinceDays,
            maxPerQuery,
            options
          )
        )
      );

      const fallbackCandidates: RawCandidate[] = [];
      let fallbackFailures = 0;
      let fallbackError: string | undefined;

      for (const result of settled) {
        if (result.status === "fulfilled") {
          fallbackCandidates.push(...result.value);
        } else {
          fallbackFailures += 1;
          fallbackError =
            result.reason instanceof Error ? result.reason.message : String(result.reason);
        }
      }

      if (fallbackFailures < settled.length) {
        return {
          source: "exa",
          candidates: fallbackCandidates,
          health: {
            source: "exa",
            status: "degraded",
            fetchedCount: 0,
            latencyMs: Date.now() - startedAt,
            error: `${exaError ?? "Exa unavailable"}; served via Tavily fallback`,
          },
          fallbackHealth: {
            source: "fallback",
            status: fallbackFailures === 0 ? "ok" : "degraded",
            fetchedCount: fallbackCandidates.length,
            latencyMs: Date.now() - fallbackStartedAt,
            ...(fallbackFailures > 0 && fallbackError ? { error: fallbackError } : {}),
          },
        };
      }

      return {
        source: "exa",
        candidates: [],
        health: {
          source: "exa",
          status: env.EXA_API_KEY ? "failed" : "skipped",
          fetchedCount: 0,
          latencyMs: Date.now() - startedAt,
          error: exaError,
        },
        fallbackHealth: {
          source: "fallback",
          status: "failed",
          fetchedCount: 0,
          latencyMs: Date.now() - fallbackStartedAt,
          error: fallbackError ?? "Tavily fallback failed",
        },
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        source: "exa",
        candidates: [],
        health: {
          source: "exa",
          status: env.EXA_API_KEY ? "failed" : "skipped",
          fetchedCount: 0,
          latencyMs: Date.now() - startedAt,
          error: exaError,
        },
        fallbackHealth: {
          source: "fallback",
          status: "failed",
          fetchedCount: 0,
          latencyMs: Date.now() - fallbackStartedAt,
          error: message,
        },
      };
    }
  }
}
