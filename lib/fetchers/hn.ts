import {
  isFetcherEnabled,
  trimCandidateText,
  type Candidate,
  type Fetcher,
} from "./types";

const ALGOLIA_HN_SEARCH_URL = "https://hn.algolia.com/api/v1/search";
const HN_ITEM_BASE_URL = "https://news.ycombinator.com/item?id=";
const HN_USER_BASE_URL = "https://news.ycombinator.com/user?id=";
const HN_HITS_PER_PAGE = 30;
const DEFAULT_PAUSE_MS = 250;
const MS_PER_DAY = 86_400_000;
const SELF_PROMO_TITLE_RE = /^(?:show|launch)\s+hn:/i;

export interface HnFetcherOptions {
  fetchImpl?: typeof fetch;
  pauseMs?: number;
  nowMs?: () => number;
  env?: Record<string, string | undefined>;
}

interface AlgoliaHnHit {
  objectID?: string | number | null;
  author?: string | null;
  created_at?: string | null;
  created_at_i?: number | null;
  title?: string | null;
  story_title?: string | null;
  story_text?: string | null;
  comment_text?: string | null;
}

interface AlgoliaHnResponse {
  hits?: unknown;
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
};

function decodeHtmlEntities(input: string): string {
  return input.replace(
    /&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g,
    (match, entity: string) => {
      if (entity.startsWith("#x") || entity.startsWith("#X")) {
        const codePoint = Number.parseInt(entity.slice(2), 16);
        if (
          Number.isFinite(codePoint) &&
          codePoint >= 0 &&
          codePoint <= 0x10ffff
        ) {
          return String.fromCodePoint(codePoint);
        }
        return match;
      }

      if (entity.startsWith("#")) {
        const codePoint = Number.parseInt(entity.slice(1), 10);
        if (
          Number.isFinite(codePoint) &&
          codePoint >= 0 &&
          codePoint <= 0x10ffff
        ) {
          return String.fromCodePoint(codePoint);
        }
        return match;
      }

      const named = NAMED_HTML_ENTITIES[entity.toLowerCase()];
      return named !== undefined ? named : match;
    }
  );
}

export function stripHtml(input: string): string {
  const withLineBreaks = input
    .replace(/\r\n?/g, "\n")
    .replace(/<(?:br\s*\/?|\/?(?:p|div|li|pre|blockquote|h[1-6]))\b[^>]*>/gi, "\n");

  const withoutTags = withLineBreaks.replace(/<[^>]+>/g, "");
  const decoded = decodeHtmlEntities(withoutTags);

  return decoded
    .replace(/[ \t]+/g, " ")
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function mapHitToCandidate(hit: AlgoliaHnHit): Candidate | null {
  const rawId =
    hit.objectID !== undefined && hit.objectID !== null
      ? String(hit.objectID).trim()
      : "";
  if (!rawId) {
    return null;
  }

  const rawAuthor = typeof hit.author === "string" ? hit.author.trim() : "";
  const authorName = rawAuthor || null;
  const authorProfileUrl = authorName
    ? `${HN_USER_BASE_URL}${encodeURIComponent(authorName)}`
    : null;

  const postedAt =
    typeof hit.created_at === "string" && hit.created_at.trim()
      ? hit.created_at.trim()
      : typeof hit.created_at_i === "number" && Number.isFinite(hit.created_at_i)
        ? new Date(hit.created_at_i * 1000).toISOString()
        : null;

  const rawTitle =
    (typeof hit.title === "string" && hit.title.trim()) ||
    (typeof hit.story_title === "string" && hit.story_title.trim()) ||
    null;
  const title = rawTitle ? stripHtml(rawTitle) : null;

  const isComment =
    typeof hit.comment_text === "string" && hit.comment_text.trim().length > 0;
  if (!isComment && title && SELF_PROMO_TITLE_RE.test(title)) {
    return null;
  }

  const rawBody =
    (typeof hit.comment_text === "string" && hit.comment_text.trim()) ||
    (typeof hit.story_text === "string" && hit.story_text.trim()) ||
    null;
  const body = rawBody ? stripHtml(rawBody) : null;

  const combinedText =
    title && body
      ? title === body
        ? body
        : `${title}\n\n${body}`
      : body || title || "";

  const text = trimCandidateText(combinedText);
  if (!text) {
    return null;
  }

  return {
    source: "hn",
    url: `${HN_ITEM_BASE_URL}${encodeURIComponent(rawId)}`,
    authorName,
    authorProfileUrl,
    postedAt,
    title,
    text,
  };
}

export function createHnFetcher(options: HnFetcherOptions = {}): Fetcher {
  const fetchImpl = options.fetchImpl ?? fetch;
  const pauseMs = options.pauseMs ?? DEFAULT_PAUSE_MS;
  const nowMs = options.nowMs ?? (() => Date.now());
  const env = options.env;

  return {
    source: "hn",

    enabled(): boolean {
      return env !== undefined
        ? isFetcherEnabled("hn", env)
        : isFetcherEnabled("hn");
    },

    async search(queries: string[], sinceDays: number): Promise<Candidate[]> {
      const cleanedQueries = queries
        .map((q) => q.trim())
        .filter((q) => q.length > 0);

      if (cleanedQueries.length === 0) {
        return [];
      }

      const safeSinceDays =
        Number.isFinite(sinceDays) && sinceDays > 0 ? sinceDays : 0;
      const cutoffEpochSeconds = Math.floor(
        (nowMs() - safeSinceDays * MS_PER_DAY) / 1000
      );

      const seenUrls = new Set<string>();
      const candidates: Candidate[] = [];

      for (let i = 0; i < cleanedQueries.length; i++) {
        const query = cleanedQueries[i];
        const requestUrl = new URL(ALGOLIA_HN_SEARCH_URL);
        requestUrl.searchParams.set("query", query);
        requestUrl.searchParams.set("tags", "(story,comment)");
        requestUrl.searchParams.set(
          "numericFilters",
          `created_at_i>${cutoffEpochSeconds}`
        );
        requestUrl.searchParams.set("hitsPerPage", String(HN_HITS_PER_PAGE));

        try {
          const response = await fetchImpl(requestUrl.toString(), {
            headers: {
              Accept: "application/json",
            },
          });

          if (!response.ok) {
            console.warn(
              `[hn-fetcher] Algolia HN API returned HTTP ${response.status} for query "${query}"`
            );
          } else {
            const payload = (await response.json()) as AlgoliaHnResponse;
            if (Array.isArray(payload?.hits)) {
              for (const rawHit of payload.hits) {
                if (!rawHit || typeof rawHit !== "object") {
                  continue;
                }
                const candidate = mapHitToCandidate(rawHit as AlgoliaHnHit);
                if (!candidate || seenUrls.has(candidate.url)) {
                  continue;
                }
                seenUrls.add(candidate.url);
                candidates.push(candidate);
              }
            }
          }
        } catch (error) {
          console.warn(
            `[hn-fetcher] Failed fetching Algolia HN API for query "${query}":`,
            error instanceof Error ? error.message : String(error)
          );
        }

        if (i < cleanedQueries.length - 1 && pauseMs > 0) {
          await sleep(pauseMs);
        }
      }

      return candidates;
    },
  };
}

export const hnFetcher: Fetcher = createHnFetcher();

export default hnFetcher;
