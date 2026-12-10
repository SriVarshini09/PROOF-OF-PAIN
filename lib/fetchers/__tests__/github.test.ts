import { describe, expect, it, vi } from "vitest";
import githubSample from "./fixtures/github-sample.json";
import { createGithubFetcher } from "../github";
import { MAX_CANDIDATE_TEXT_LENGTH } from "../types";

const FIXED_NOW_MS = Date.parse("2026-12-10T21:00:00.000Z");

function jsonResponse(
  body: unknown,
  init: { status?: number; headers?: Record<string, string> } = {}
): Response {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: {
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
  });
}

describe("createGithubFetcher", () => {
  describe("enabled()", () => {
    it("returns false when GITHUB_TOKEN is missing or empty", () => {
      expect(createGithubFetcher({ env: {} }).enabled()).toBe(false);
      expect(
        createGithubFetcher({ env: { GITHUB_TOKEN: "   " } }).enabled()
      ).toBe(false);
    });

    it("returns false when FETCHER_GITHUB_ENABLED is false or 0", () => {
      expect(
        createGithubFetcher({
          env: {
            GITHUB_TOKEN: "ghp_test_token",
            FETCHER_GITHUB_ENABLED: "false",
          },
        }).enabled()
      ).toBe(false);

      expect(
        createGithubFetcher({
          env: {
            GITHUB_TOKEN: "ghp_test_token",
            FETCHER_GITHUB_ENABLED: "0",
          },
        }).enabled()
      ).toBe(false);
    });

    it("returns true when GITHUB_TOKEN is set and fetcher is enabled", () => {
      expect(
        createGithubFetcher({
          env: { GITHUB_TOKEN: "ghp_test_token" },
        }).enabled()
      ).toBe(true);
    });

    it("returns empty array without calling fetch when disabled", async () => {
      const fetchMock = vi.fn();
      const fetcher = createGithubFetcher({
        fetchImpl: fetchMock as unknown as typeof fetch,
        env: {},
      });

      const results = await fetcher.search(["stripe webhook"], 30);
      expect(results).toEqual([]);
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe("search() request formatting and candidate mapping", () => {
    it("sends required headers and query params and maps fields with 2000-char trimming", async () => {
      const fetchMock = vi.fn<typeof fetch>(async () =>
        jsonResponse(githubSample, {
          headers: { "x-ratelimit-remaining": "28" },
        })
      );
      const sleepMock = vi.fn(async () => {});

      const fetcher = createGithubFetcher({
        fetchImpl: fetchMock,
        sleepMs: sleepMock,
        nowMs: () => FIXED_NOW_MS,
        env: { GITHUB_TOKEN: "ghp_secret_123" },
      });

      const candidates = await fetcher.search(["webhook retry"], 30);

      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [calledUrl, calledInit] = fetchMock.mock.calls[0];
      const parsed = new URL(String(calledUrl));
      expect(parsed.origin + parsed.pathname).toBe(
        "https://api.github.com/search/issues"
      );
      expect(parsed.searchParams.get("q")).toBe(
        "webhook retry is:issue created:>=2026-11-10"
      );
      expect(parsed.searchParams.get("sort")).toBe("created");
      expect(parsed.searchParams.get("order")).toBe("desc");
      expect(parsed.searchParams.get("per_page")).toBe("30");

      const headers = calledInit?.headers as Record<string, string>;
      expect(headers.Authorization).toBe("Bearer ghp_secret_123");
      expect(headers.Accept).toBe("application/vnd.github+json");
      expect(headers["X-GitHub-Api-Version"]).toBe("2022-11-28");
      expect(headers["User-Agent"]).toBe("proof-of-pain");

      expect(candidates).toHaveLength(3);
      expect(candidates[0]).toEqual({
        source: "github",
        url: "https://github.com/acme-tools/billing-cli/issues/412",
        authorName: "maya-ops",
        authorProfileUrl: "https://github.com/maya-ops",
        postedAt: "2026-12-08T15:30:00Z",
        title: "Stripe webhook retries silently drop invoice updates",
        text: "Stripe webhook retries silently drop invoice updates\n\nWe have been fighting this in production for two weeks. Every time a webhook times out, the retry handler skips idempotency checks and drops the invoice update completely.",
      });

      expect(candidates[1]).toEqual({
        source: "github",
        url: "https://github.com/open-stack/sync-engine/issues/98",
        authorName: null,
        authorProfileUrl: null,
        postedAt: "2026-12-05T09:12:44Z",
        title: "CSV export crashes with OOM above 50k rows",
        text: "CSV export crashes with OOM above 50k rows",
      });

      expect(candidates[2].text.length).toBe(MAX_CANDIDATE_TEXT_LENGTH);
      expect(candidates[2].text.startsWith("Need a way to export compliance logs")).toBe(
        true
      );
      expect(sleepMock).not.toHaveBeenCalled();
    });

    it("deduplicates candidates by url across multiple queries", async () => {
      const secondPage = {
        total_count: 2,
        incomplete_results: false,
        items: [
          githubSample.items[0],
          {
            id: 245001009,
            number: 15,
            html_url: "https://github.com/other-org/repo/issues/15",
            title: "Unique second query issue",
            body: "Fresh pain point from query two.",
            created_at: "2026-12-09T11:00:00Z",
            user: {
              login: "alex-dev",
              html_url: "https://github.com/alex-dev",
            },
          },
        ],
      };

      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(githubSample, {
            headers: { "x-ratelimit-remaining": "25" },
          })
        )
        .mockResolvedValueOnce(
          jsonResponse(secondPage, {
            headers: { "x-ratelimit-remaining": "24" },
          })
        );

      const fetcher = createGithubFetcher({
        fetchImpl: fetchMock as unknown as typeof fetch,
        sleepMs: vi.fn(async () => {}),
        nowMs: () => FIXED_NOW_MS,
        env: { GITHUB_TOKEN: "ghp_secret_123" },
      });

      const candidates = await fetcher.search(["query one", "query two"], 90);
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(candidates).toHaveLength(4);
      expect(candidates.map((c) => c.url)).toEqual([
        "https://github.com/acme-tools/billing-cli/issues/412",
        "https://github.com/open-stack/sync-engine/issues/98",
        "https://github.com/dev-org/audit-log/issues/77",
        "https://github.com/other-org/repo/issues/15",
      ]);
    });
  });

  describe("rate-limit handling", () => {
    it("waits using retry-after header and retries on 429", async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(
            { message: "You have exceeded a secondary rate limit." },
            {
              status: 429,
              headers: { "retry-after": "12" },
            }
          )
        )
        .mockResolvedValueOnce(
          jsonResponse(githubSample, {
            headers: { "x-ratelimit-remaining": "29" },
          })
        );
      const sleepMock = vi.fn(async () => {});

      const fetcher = createGithubFetcher({
        fetchImpl: fetchMock as unknown as typeof fetch,
        sleepMs: sleepMock,
        nowMs: () => FIXED_NOW_MS,
        env: { GITHUB_TOKEN: "ghp_secret_123" },
      });

      const candidates = await fetcher.search(["webhook retry"], 30);

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(sleepMock).toHaveBeenCalledTimes(1);
      expect(sleepMock).toHaveBeenCalledWith(12_000);
      expect(candidates).toHaveLength(3);
    });

    it("waits using x-ratelimit-reset (capped at 65s) and retries on 403 with remaining=0", async () => {
      const resetEpochSeconds = Math.floor(FIXED_NOW_MS / 1000) + 120;
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(
            { message: "API rate limit exceeded" },
            {
              status: 403,
              headers: {
                "x-ratelimit-remaining": "0",
                "x-ratelimit-reset": String(resetEpochSeconds),
              },
            }
          )
        )
        .mockResolvedValueOnce(
          jsonResponse(githubSample, {
            headers: { "x-ratelimit-remaining": "29" },
          })
        );
      const sleepMock = vi.fn(async () => {});

      const fetcher = createGithubFetcher({
        fetchImpl: fetchMock as unknown as typeof fetch,
        sleepMs: sleepMock,
        nowMs: () => FIXED_NOW_MS,
        env: { GITHUB_TOKEN: "ghp_secret_123" },
      });

      const candidates = await fetcher.search(["webhook retry"], 30);

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(sleepMock).toHaveBeenCalledTimes(1);
      expect(sleepMock).toHaveBeenCalledWith(65_000);
      expect(candidates).toHaveLength(3);
    });

    it("proactively waits before the next query when 200 response has x-ratelimit-remaining=0", async () => {
      const resetEpochSeconds = Math.floor(FIXED_NOW_MS / 1000) + 15;
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse(
            { total_count: 1, items: [githubSample.items[0]] },
            {
              headers: {
                "x-ratelimit-remaining": "0",
                "x-ratelimit-reset": String(resetEpochSeconds),
              },
            }
          )
        )
        .mockResolvedValueOnce(
          jsonResponse(
            { total_count: 1, items: [githubSample.items[1]] },
            {
              headers: {
                "x-ratelimit-remaining": "29",
              },
            }
          )
        );
      const sleepMock = vi.fn(async () => {});

      const fetcher = createGithubFetcher({
        fetchImpl: fetchMock as unknown as typeof fetch,
        sleepMs: sleepMock,
        nowMs: () => FIXED_NOW_MS,
        env: { GITHUB_TOKEN: "ghp_secret_123" },
      });

      const candidates = await fetcher.search(["first", "second"], 30);

      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(sleepMock).toHaveBeenCalledTimes(1);
      expect(sleepMock).toHaveBeenCalledWith(15_000);
      expect(candidates).toHaveLength(2);
    });

    it("throws on non-rate-limit HTTP errors without retrying", async () => {
      const fetchMock = vi.fn(async () =>
        jsonResponse(
          { message: "Bad credentials" },
          {
            status: 401,
            headers: { "x-ratelimit-remaining": "29" },
          }
        )
      );
      const sleepMock = vi.fn(async () => {});

      const fetcher = createGithubFetcher({
        fetchImpl: fetchMock as unknown as typeof fetch,
        sleepMs: sleepMock,
        nowMs: () => FIXED_NOW_MS,
        env: { GITHUB_TOKEN: "bad_token" },
      });

      await expect(fetcher.search(["webhook"], 30)).rejects.toThrow("401");
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(sleepMock).not.toHaveBeenCalled();
    });
  });
});
