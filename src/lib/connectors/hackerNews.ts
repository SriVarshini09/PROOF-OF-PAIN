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

const HN_ALGOLIA_ENDPOINT = "https://hn.algolia.com/api/v1/search_by_date";

interface HnAlgoliaHit {
  objectID?: string;
  title?: string | null;
  story_title?: string | null;
  story_text?: string | null;
  comment_text?: string | null;
  author?: string | null;
  created_at?: string | null;
  created_at_i?: number | null;
  points?: number | null;
  num_comments?: number | null;
  url?: string | null;
}

interface HnAlgoliaResponse {
  hits?: HnAlgoliaHit[];
}

async function queryHnTag(
  phrase: string,
  tag: "ask_hn" | "comment",
  cutoffUnix: number,
  hitsPerPage: number,
  problemStatementId: string | null,
  options?: ConnectorFetchOptions
): Promise<RawCandidate[]> {
  const params = new URLSearchParams({
    query: phrase,
    tags: tag,
    numericFilters: `created_at_i>${cutoffUnix}`,
    hitsPerPage: String(hitsPerPage),
  });

  const url = `${HN_ALGOLIA_ENDPOINT}?${params.toString()}`;
  const response = await fetchWithTimeout(
    url,
    {
      method: "GET",
      headers: { Accept: "application/json" },
    },
    options
  );

  if (!response.ok) {
    throw new Error(`HN Algolia HTTP ${response.status}`);
  }

  const data = (await response.json()) as HnAlgoliaResponse;
  const candidates: RawCandidate[] = [];

  for (const hit of data.hits ?? []) {
    if (!hit.objectID) {
      continue;
    }

    const itemUrl = `https://news.ycombinator.com/item?id=${hit.objectID}`;
    if (!isIngestionUrlAllowed(itemUrl)) {
      continue;
    }

    const rawBody =
      tag === "comment"
        ? (hit.comment_text ?? "")
        : [hit.title ?? "", hit.story_text ?? ""].filter(Boolean).join("\n");
    const excerpt = stripHtmlToText(rawBody);
    if (!excerpt) {
      continue;
    }

    const publishedAt =
      hit.created_at ??
      (typeof hit.created_at_i === "number"
        ? new Date(hit.created_at_i * 1000).toISOString()
        : new Date().toISOString());

    const author = hit.author?.trim() || null;
    candidates.push({
      source: "hacker_news",
      url: itemUrl,
      canonicalUrl: canonicalizeUrl(itemUrl),
      title: (hit.title ?? hit.story_title ?? `HN #${hit.objectID}`).trim(),
      excerpt,
      authorHandle: author,
      authorPublicLink: author
        ? `https://news.ycombinator.com/user?id=${encodeURIComponent(author)}`
        : null,
      publishedAt,
      problemStatementId,
      isReplyFriendlyThread: true,
      isLockedOrArchivedThread: false,
      engagementScore: (hit.points ?? 0) + (hit.num_comments ?? 0) * 2,
      metadata: { hnTag: tag },
    });
  }

  return candidates;
}

export class HackerNewsConnector implements SourceConnector {
  public readonly name = "hacker_news";

  public async fetch(
    query: ConnectorQuery,
    options?: ConnectorFetchOptions
  ): Promise<ConnectorResult> {
    const startedAt = Date.now();
    const phrases = buildQueryPhrases(query, 5);
    const sinceDays = query.sinceDays ?? DEFAULT_SINCE_DAYS;
    const now = query.now ?? new Date();
    const cutoffUnix = Math.floor((now.getTime() - sinceDays * 24 * 60 * 60 * 1000) / 1000);
    const hitsPerPage = query.maxResultsPerQuery ?? 12;

    if (phrases.length === 0) {
      return {
        source: "hacker_news",
        candidates: [],
        health: {
          source: "hacker_news",
          status: "skipped",
          fetchedCount: 0,
          latencyMs: Date.now() - startedAt,
          error: "No search phrases provided",
        },
      };
    }

    const requests: Array<Promise<RawCandidate[]>> = [];
    for (const { phrase, problemStatementId } of phrases) {
      requests.push(
        queryHnTag(phrase, "ask_hn", cutoffUnix, hitsPerPage, problemStatementId, options)
      );
      requests.push(
        queryHnTag(phrase, "comment", cutoffUnix, hitsPerPage, problemStatementId, options)
      );
    }

    const settled = await Promise.allSettled(requests);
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
      source: "hacker_news",
      candidates,
      health: {
        source: "hacker_news",
        status,
        fetchedCount: candidates.length,
        latencyMs: Date.now() - startedAt,
        ...(lastError ? { error: lastError } : {}),
      },
    };
  }
}
