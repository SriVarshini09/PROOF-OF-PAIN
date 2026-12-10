import {
  isFetcherEnabled,
  trimCandidateText,
  type Candidate,
  type Fetcher,
} from "./types";

const GITHUB_SEARCH_ISSUES_URL = "https://api.github.com/search/issues";
const GITHUB_API_VERSION = "2022-11-28";
const GITHUB_USER_AGENT = "proof-of-pain";
const PER_PAGE = 30;
const MAX_RATE_LIMIT_WAIT_MS = 65_000;
const MAX_RATE_LIMIT_RETRIES = 2;
const DEFAULT_RETRY_WAIT_MS = 1_000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface CreateGithubFetcherOptions {
  fetchImpl?: typeof fetch;
  sleepMs?: (ms: number) => Promise<void>;
  nowMs?: () => number;
  env?: Record<string, string | undefined>;
}

interface GithubIssueUser {
  login?: string | null;
  html_url?: string | null;
}

interface GithubIssueItem {
  html_url?: string | null;
  title?: string | null;
  body?: string | null;
  created_at?: string | null;
  user?: GithubIssueUser | null;
}

interface GithubSearchIssuesResponse {
  total_count?: number;
  incomplete_results?: boolean;
  items?: GithubIssueItem[];
}

function defaultSleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function getGithubToken(env: Record<string, string | undefined>): string {
  return env.GITHUB_TOKEN?.trim() ?? "";
}

function formatSinceDate(nowMs: number, sinceDays: number): string {
  const clampedDays = Math.max(0, Math.floor(sinceDays));
  const cutoff = new Date(nowMs - clampedDays * MS_PER_DAY);
  return cutoff.toISOString().slice(0, 10);
}

function parseHeaderNumber(headers: Headers, name: string): number | null {
  const raw = headers.get(name);
  if (raw === null) {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed === "") {
    return null;
  }
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseRetryAfterMs(headers: Headers, nowMs: number): number | null {
  const raw = headers.get("retry-after");
  if (raw === null) {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed === "") {
    return null;
  }
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds)) {
    return Math.max(0, Math.ceil(seconds * 1000));
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    return Math.max(0, dateMs - nowMs);
  }
  return null;
}

function computeRateLimitWaitMs(
  headers: Headers,
  nowMs: number,
  attempt: number
): number {
  const retryAfterMs = parseRetryAfterMs(headers, nowMs);
  if (retryAfterMs !== null) {
    return Math.min(MAX_RATE_LIMIT_WAIT_MS, retryAfterMs);
  }

  const resetSeconds = parseHeaderNumber(headers, "x-ratelimit-reset");
  if (resetSeconds !== null) {
    const deltaMs = resetSeconds * 1000 - nowMs;
    const waitMs = deltaMs > 0 ? Math.ceil(deltaMs) : DEFAULT_RETRY_WAIT_MS;
    return Math.min(MAX_RATE_LIMIT_WAIT_MS, waitMs);
  }

  return Math.min(MAX_RATE_LIMIT_WAIT_MS, DEFAULT_RETRY_WAIT_MS * (attempt + 1));
}

function isRateLimitedResponse(response: Response): boolean {
  if (response.status === 429) {
    return true;
  }
  if (response.status !== 403) {
    return false;
  }
  if (response.headers.get("retry-after") !== null) {
    return true;
  }
  const remaining = parseHeaderNumber(response.headers, "x-ratelimit-remaining");
  return remaining === 0;
}

function mapIssueToCandidate(item: GithubIssueItem): Candidate | null {
  const url = item.html_url?.trim();
  if (!url) {
    return null;
  }
  const title = item.title ?? null;
  const rawText = `${item.title ?? ""}\n\n${item.body ?? ""}`;

  return {
    source: "github",
    url,
    authorName: item.user?.login ?? null,
    authorProfileUrl: item.user?.html_url ?? null,
    postedAt: item.created_at ?? null,
    title,
    text: trimCandidateText(rawText),
  };
}

export function createGithubFetcher(
  options: CreateGithubFetcherOptions = {}
): Fetcher {
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleepMs = options.sleepMs ?? defaultSleepMs;
  const nowMs = options.nowMs ?? (() => Date.now());
  const getEnv = (): Record<string, string | undefined> =>
    options.env ?? process.env;

  return {
    source: "github",

    enabled(): boolean {
      const env = getEnv();
      if (!isFetcherEnabled("github", env)) {
        return false;
      }
      return getGithubToken(env).length > 0;
    },

    async search(queries: string[], sinceDays: number): Promise<Candidate[]> {
      if (!this.enabled()) {
        return [];
      }

      const token = getGithubToken(getEnv());
      const cleanedQueries = queries
        .map((query) => query.trim())
        .filter((query) => query.length > 0);

      if (cleanedQueries.length === 0) {
        return [];
      }

      const sinceDate = formatSinceDate(nowMs(), sinceDays);
      const seenUrls = new Set<string>();
      const candidates: Candidate[] = [];

      for (let i = 0; i < cleanedQueries.length; i++) {
        const query = cleanedQueries[i];
        const requestUrl = new URL(GITHUB_SEARCH_ISSUES_URL);
        requestUrl.searchParams.set(
          "q",
          `${query} is:issue created:>=${sinceDate}`
        );
        requestUrl.searchParams.set("sort", "created");
        requestUrl.searchParams.set("order", "desc");
        requestUrl.searchParams.set("per_page", String(PER_PAGE));

        for (let attempt = 0; attempt <= MAX_RATE_LIMIT_RETRIES; attempt++) {
          const response = await fetchImpl(requestUrl.toString(), {
            method: "GET",
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: "application/vnd.github+json",
              "X-GitHub-Api-Version": GITHUB_API_VERSION,
              "User-Agent": GITHUB_USER_AGENT,
            },
          });

          if (isRateLimitedResponse(response)) {
            if (attempt < MAX_RATE_LIMIT_RETRIES) {
              const waitMs = computeRateLimitWaitMs(
                response.headers,
                nowMs(),
                attempt
              );
              await sleepMs(waitMs);
              continue;
            }
            throw new Error(
              `GitHub search API rate limit exceeded (${response.status})`
            );
          }

          if (!response.ok) {
            throw new Error(
              `GitHub search API request failed with status ${response.status}`
            );
          }

          const payload = (await response.json()) as GithubSearchIssuesResponse;
          const items = Array.isArray(payload.items) ? payload.items : [];

          for (const item of items) {
            const candidate = mapIssueToCandidate(item);
            if (!candidate || seenUrls.has(candidate.url)) {
              continue;
            }
            seenUrls.add(candidate.url);
            candidates.push(candidate);
          }

          if (i < cleanedQueries.length - 1) {
            const remaining = parseHeaderNumber(
              response.headers,
              "x-ratelimit-remaining"
            );
            if (remaining === 0) {
              const waitMs = computeRateLimitWaitMs(
                response.headers,
                nowMs(),
                0
              );
              await sleepMs(waitMs);
            }
          }

          break;
        }
      }

      return candidates;
    },
  };
}

export const githubFetcher: Fetcher = createGithubFetcher();
