import {
  isFetcherEnabled,
  trimCandidateText,
  type Candidate,
  type Fetcher,
} from "./types";

const STACKEXCHANGE_API_URL =
  "https://api.stackexchange.com/2.3/search/advanced";

export const STACKEXCHANGE_SITES = [
  "stackoverflow",
  "superuser",
  "webapps",
  "softwarerecs",
] as const;

const PAGE_SIZE = 20;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface StackExchangeFetcherOptions {
  fetchImpl?: typeof fetch;
  sleepMs?: (ms: number) => Promise<void>;
  nowMs?: () => number;
  env?: Record<string, string | undefined>;
}

interface StackExchangeOwner {
  display_name?: string;
  link?: string;
}

interface StackExchangeQuestion {
  link?: string;
  title?: string;
  body?: string;
  creation_date?: number;
  owner?: StackExchangeOwner;
}

interface StackExchangeSearchResponse {
  items?: StackExchangeQuestion[];
  has_more?: boolean;
  backoff?: number;
  quota_max?: number;
  quota_remaining?: number;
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
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  hellip: "…",
  copy: "©",
  reg: "®",
  trade: "™",
};

export function decodeHtmlEntities(input: string): string {
  return input.replace(
    /&(?:#(\d+)|#x([0-9a-fA-F]+)|([a-zA-Z]+));/g,
    (match, dec: string | undefined, hex: string | undefined, named: string | undefined) => {
      if (dec !== undefined) {
        const codePoint = Number.parseInt(dec, 10);
        if (codePoint >= 0 && codePoint <= 0x10ffff) {
          return String.fromCodePoint(codePoint);
        }
        return match;
      }
      if (hex !== undefined) {
        const codePoint = Number.parseInt(hex, 16);
        if (codePoint >= 0 && codePoint <= 0x10ffff) {
          return String.fromCodePoint(codePoint);
        }
        return match;
      }
      if (named !== undefined) {
        const replacement = NAMED_HTML_ENTITIES[named.toLowerCase()];
        if (replacement !== undefined) {
          return replacement;
        }
      }
      return match;
    }
  );
}

export function stripHtml(input: string): string {
  const withoutScripts = input
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ");

  const withBlockSpacing = withoutScripts
    .replace(
      /<\/?(?:p|div|br|li|ul|ol|h[1-6]|pre|blockquote|tr|td|th|hr|section|article)\b[^>]*>/gi,
      " "
    )
    .replace(/<[^>]+>/g, "");

  return decodeHtmlEntities(withBlockSpacing).replace(/\s+/g, " ").trim();
}

const SE_STOP_WORDS = new Set([
  "a",
  "about",
  "all",
  "am",
  "an",
  "and",
  "any",
  "are",
  "as",
  "at",
  "be",
  "been",
  "being",
  "but",
  "by",
  "can",
  "could",
  "did",
  "do",
  "does",
  "doing",
  "done",
  "for",
  "from",
  "get",
  "getting",
  "got",
  "had",
  "has",
  "have",
  "having",
  "he",
  "her",
  "here",
  "hers",
  "him",
  "his",
  "how",
  "i",
  "if",
  "in",
  "into",
  "is",
  "it",
  "its",
  "just",
  "like",
  "make",
  "me",
  "more",
  "most",
  "my",
  "no",
  "not",
  "now",
  "of",
  "on",
  "one",
  "only",
  "or",
  "other",
  "our",
  "out",
  "over",
  "really",
  "she",
  "should",
  "so",
  "some",
  "still",
  "than",
  "that",
  "the",
  "their",
  "them",
  "then",
  "there",
  "these",
  "they",
  "this",
  "those",
  "through",
  "to",
  "too",
  "up",
  "us",
  "use",
  "used",
  "using",
  "very",
  "want",
  "was",
  "way",
  "we",
  "were",
  "what",
  "when",
  "where",
  "which",
  "while",
  "who",
  "why",
  "will",
  "with",
  "without",
  "would",
  "you",
  "your",
]);

export function extractFallbackKeywords(query: string): string | null {
  const rawTokens = query
    .trim()
    .split(/\s+/)
    .map((token) => token.replace(/^[^a-zA-Z0-9+#._-]+|[^a-zA-Z0-9+#._-]+$/g, ""))
    .filter((token) => token.length > 0);

  if (rawTokens.length < 3) {
    return null;
  }

  const seen = new Set<string>();
  const informative: Array<{ token: string; index: number }> = [];

  rawTokens.forEach((token, index) => {
    const lower = token.toLowerCase();
    if (lower.length < 2 || SE_STOP_WORDS.has(lower) || seen.has(lower)) {
      return;
    }
    seen.add(lower);
    informative.push({ token, index });
  });

  if (informative.length < 2) {
    return null;
  }

  const topTwo = [...informative]
    .sort((a, b) => b.token.length - a.token.length || a.index - b.index)
    .slice(0, 2)
    .sort((a, b) => a.index - b.index)
    .map((item) => item.token);

  const fallback = topTwo.join(" ");
  if (fallback.toLowerCase() === query.trim().toLowerCase()) {
    return null;
  }

  return fallback;
}

const defaultSleepMs = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

function mapQuestionToCandidate(item: StackExchangeQuestion): Candidate | null {
  const url = item.link?.trim();
  if (!url) {
    return null;
  }

  const rawTitle = item.title ? stripHtml(item.title) : "";
  const title = rawTitle.length > 0 ? rawTitle : null;
  const body = item.body ? stripHtml(item.body) : "";

  const combinedText =
    title && body ? `${title}\n\n${body}` : title ?? body;

  const rawAuthorName = item.owner?.display_name
    ? decodeHtmlEntities(item.owner.display_name).replace(/\s+/g, " ").trim()
    : "";
  const authorName = rawAuthorName.length > 0 ? rawAuthorName : null;

  const rawAuthorProfileUrl = item.owner?.link?.trim() ?? "";
  const authorProfileUrl =
    rawAuthorProfileUrl.length > 0 ? rawAuthorProfileUrl : null;

  const postedAt =
    typeof item.creation_date === "number" &&
    Number.isFinite(item.creation_date) &&
    item.creation_date > 0
      ? new Date(item.creation_date * 1000).toISOString()
      : null;

  return {
    source: "stackexchange",
    url,
    authorName,
    authorProfileUrl,
    postedAt,
    title,
    text: trimCandidateText(combinedText),
  };
}

export function createStackExchangeFetcher(
  options: StackExchangeFetcherOptions = {}
): Fetcher {
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleepMs = options.sleepMs ?? defaultSleepMs;
  const nowMs = options.nowMs ?? Date.now;
  const getEnv = (): Record<string, string | undefined> => options.env ?? process.env;

  return {
    source: "stackexchange",

    enabled(): boolean {
      return isFetcherEnabled("stackexchange", getEnv());
    },

    async search(queries: string[], sinceDays: number): Promise<Candidate[]> {
      const normalizedQueries: string[] = [];
      const seenQueries = new Set<string>();
      for (const rawQuery of queries) {
        const trimmed = rawQuery.trim();
        if (trimmed.length > 0 && !seenQueries.has(trimmed)) {
          seenQueries.add(trimmed);
          normalizedQueries.push(trimmed);
        }
      }

      if (normalizedQueries.length === 0) {
        return [];
      }

      const safeSinceDays = Math.max(0, sinceDays);
      const fromDate = Math.max(
        0,
        Math.floor((nowMs() - safeSinceDays * MS_PER_DAY) / 1000)
      );
      const apiKey = getEnv().STACKEXCHANGE_KEY?.trim();

      const seenUrls = new Set<string>();
      const candidates: Candidate[] = [];
      let pendingBackoffMs = 0;
      let quotaExhausted = false;

      const executeSiteQuery = async (
        searchQuery: string,
        site: (typeof STACKEXCHANGE_SITES)[number]
      ): Promise<number | null> => {
        if (pendingBackoffMs > 0) {
          await sleepMs(pendingBackoffMs);
          pendingBackoffMs = 0;
        }

        const url = new URL(STACKEXCHANGE_API_URL);
        url.searchParams.set("q", searchQuery);
        url.searchParams.set("site", site);
        url.searchParams.set("fromdate", String(fromDate));
        url.searchParams.set("pagesize", String(PAGE_SIZE));
        url.searchParams.set("order", "desc");
        url.searchParams.set("sort", "relevance");
        url.searchParams.set("filter", "withbody");
        if (apiKey) {
          url.searchParams.set("key", apiKey);
        }

        const response = await fetchImpl(url.toString(), {
          headers: {
            Accept: "application/json",
          },
        });

        if (!response.ok) {
          return null;
        }

        const payload = (await response.json()) as StackExchangeSearchResponse;
        const itemCount = Array.isArray(payload.items)
          ? payload.items.length
          : 0;

        if (Array.isArray(payload.items)) {
          for (const item of payload.items) {
            const candidate = mapQuestionToCandidate(item);
            if (!candidate || seenUrls.has(candidate.url)) {
              continue;
            }
            seenUrls.add(candidate.url);
            candidates.push(candidate);
          }
        }

        if (
          typeof payload.quota_remaining === "number" &&
          payload.quota_remaining <= 0
        ) {
          quotaExhausted = true;
        } else if (typeof payload.backoff === "number" && payload.backoff > 0) {
          pendingBackoffMs = payload.backoff * 1000;
        }

        return itemCount;
      };

      for (const query of normalizedQueries) {
        if (quotaExhausted) {
          break;
        }

        const fallbackQuery = extractFallbackKeywords(query);

        for (const site of STACKEXCHANGE_SITES) {
          if (quotaExhausted) {
            break;
          }

          const itemCount = await executeSiteQuery(query, site);

          if (itemCount === 0 && fallbackQuery && !quotaExhausted) {
            await executeSiteQuery(fallbackQuery, site);
          }
        }
      }

      return candidates;
    },
  };
}

export const stackExchangeFetcher: Fetcher = createStackExchangeFetcher();
