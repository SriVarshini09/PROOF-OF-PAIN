import { getEnv } from "@/lib/env";
import {
  DEFAULT_SINCE_DAYS,
  buildQueryPhrases,
  canonicalizeUrl,
  fetchWithTimeout,
  isIngestionUrlAllowed,
  stripHtmlToText,
  type ConnectorFetchOptions,
  type ConnectorQuery,
  type ConnectorResult,
  type RawCandidate,
  type SourceConnector,
} from "./types";

const STACK_EXCHANGE_ENDPOINT = "https://api.stackexchange.com/2.3/search/advanced";

interface StackExchangeOwner {
  display_name?: string;
  link?: string;
}

interface StackExchangeQuestion {
  question_id?: number;
  title?: string;
  body?: string;
  link?: string;
  creation_date?: number;
  last_activity_date?: number;
  closed_date?: number;
  locked_date?: number;
  score?: number;
  answer_count?: number;
  owner?: StackExchangeOwner;
}

interface StackExchangeResponse {
  items?: StackExchangeQuestion[];
  error_message?: string;
}

async function queryStackExchange(
  phrase: string,
  problemStatementId: string | null,
  fromDateUnix: number,
  pageSize: number,
  appKey: string | undefined,
  options?: ConnectorFetchOptions
): Promise<RawCandidate[]> {
  const params = new URLSearchParams({
    order: "desc",
    sort: "activity",
    q: phrase,
    site: "stackoverflow",
    fromdate: String(fromDateUnix),
    pagesize: String(pageSize),
    filter: "withbody",
  });

  if (appKey) {
    params.set("key", appKey);
  }

  const url = `${STACK_EXCHANGE_ENDPOINT}?${params.toString()}`;
  const response = await fetchWithTimeout(
    url,
    {
      method: "GET",
      headers: { Accept: "application/json" },
    },
    options
  );

  if (!response.ok) {
    throw new Error(`Stack Exchange HTTP ${response.status}`);
  }

  const data = (await response.json()) as StackExchangeResponse;
  if (data.error_message) {
    throw new Error(`Stack Exchange API error: ${data.error_message}`);
  }

  const candidates: RawCandidate[] = [];
  for (const item of data.items ?? []) {
    const link =
      item.link ??
      (item.question_id ? `https://stackoverflow.com/questions/${item.question_id}` : null);
    if (!link || !isIngestionUrlAllowed(link)) {
      continue;
    }

    const title = stripHtmlToText(item.title ?? "");
    const body = stripHtmlToText(item.body ?? "");
    const excerpt = [title, body].filter(Boolean).join("\n").trim();
    if (!excerpt) {
      continue;
    }

    const timestamp = item.last_activity_date ?? item.creation_date;
    const publishedAt = timestamp
      ? new Date(timestamp * 1000).toISOString()
      : new Date().toISOString();
    const locked = Boolean(item.closed_date || item.locked_date);
    const authorLink =
      item.owner?.link && isIngestionUrlAllowed(item.owner.link) ? item.owner.link : null;

    candidates.push({
      source: "stack_exchange",
      url: link,
      canonicalUrl: canonicalizeUrl(link),
      title: title || link,
      excerpt: excerpt.slice(0, 2400),
      authorHandle: item.owner?.display_name ? stripHtmlToText(item.owner.display_name) : null,
      authorPublicLink: authorLink,
      publishedAt,
      problemStatementId,
      isReplyFriendlyThread: !locked,
      isLockedOrArchivedThread: locked,
      engagementScore: Math.max(0, (item.score ?? 0) * 2 + (item.answer_count ?? 0)),
    });
  }

  return candidates;
}

export class StackExchangeConnector implements SourceConnector {
  public readonly name = "stack_exchange";

  public async fetch(
    query: ConnectorQuery,
    options?: ConnectorFetchOptions
  ): Promise<ConnectorResult> {
    const startedAt = Date.now();
    const env = { ...getEnv(), ...(options?.env ?? {}) };
    const phrases = buildQueryPhrases(query, 4);
    const sinceDays = query.sinceDays ?? DEFAULT_SINCE_DAYS;
    const now = query.now ?? new Date();
    const fromDateUnix = Math.floor((now.getTime() - sinceDays * 24 * 60 * 60 * 1000) / 1000);
    const pageSize = Math.min(20, query.maxResultsPerQuery ?? 10);

    if (phrases.length === 0) {
      return {
        source: "stack_exchange",
        candidates: [],
        health: {
          source: "stack_exchange",
          status: "skipped",
          fetchedCount: 0,
          latencyMs: Date.now() - startedAt,
          error: "No search phrases provided",
        },
      };
    }

    const settled = await Promise.allSettled(
      phrases.map(({ phrase, problemStatementId }) =>
        queryStackExchange(
          phrase,
          problemStatementId,
          fromDateUnix,
          pageSize,
          env.STACK_EXCHANGE_KEY,
          options
        )
      )
    );

    const candidates: RawCandidate[] = [];
    let failures = 0;
    let lastError: string | undefined;

    for (const result of settled) {
      if (result.status === "fulfilled") {
        candidates.push(...result.value);
      } else {
        failures += 1;
        lastError = result.reason instanceof Error ? result.reason.message : String(result.reason);
      }
    }

    const status = failures === 0 ? "ok" : failures < settled.length ? "degraded" : "failed";

    return {
      source: "stack_exchange",
      candidates,
      health: {
        source: "stack_exchange",
        status,
        fetchedCount: candidates.length,
        latencyMs: Date.now() - startedAt,
        ...(lastError ? { error: lastError } : {}),
      },
    };
  }
}
