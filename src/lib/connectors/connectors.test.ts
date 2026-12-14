import { describe, expect, it, vi } from "vitest";
import {
  ExaTavilyConnector,
  GitHubConnector,
  HackerNewsConnector,
  StackExchangeConnector,
  fetchAllSources,
  parseGitHubRepoSlug,
  type SourceConnector,
} from "./index";

const NOW = new Date("2026-12-13T12:00:00Z");
const RECENT_ISO = "2026-12-05T10:00:00Z";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("ExaTavilyConnector", () => {
  it("fetches from Exa and blocks social/mirror domains at ingestion layer", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () =>
      jsonResponse({
        results: [
          {
            url: "https://news.ycombinator.com/item?id=42001&utm_source=exa",
            title: "Ask HN: Paying $400/mo for flaky CI logs",
            text: "We are paying $400/mo and still grepping raw logs manually every deploy.",
            author: "builder42",
            publishedDate: RECENT_ISO,
            score: 0.91,
          },
          {
            url: "https://www.reddit.com/r/devops/comments/abc123/ci_logs/",
            title: "Blocked Reddit thread",
            text: "Should never be ingested.",
            publishedDate: RECENT_ISO,
          },
          {
            url: "https://nitter.net/founder/status/12345",
            title: "Blocked Nitter mirror",
            text: "Should never be ingested.",
            publishedDate: RECENT_ISO,
          },
        ],
      })
    );

    const connector = new ExaTavilyConnector();
    const result = await connector.fetch(
      { searchPhrases: ["flaky CI logs"], now: NOW },
      { fetchImpl: fetchMock, env: { EXA_API_KEY: "test-exa-key" } }
    );

    expect(result.health.status).toBe("ok");
    expect(result.fallbackHealth).toBeUndefined();
    expect(result.candidates.length).toBeGreaterThan(0);
    expect(result.candidates.every((c) => c.source === "exa")).toBe(true);
    expect(result.candidates.every((c) => !c.canonicalUrl.includes("reddit.com"))).toBe(true);
    expect(result.candidates.every((c) => !c.canonicalUrl.includes("nitter.net"))).toBe(true);
    expect(result.candidates[0]?.canonicalUrl).toBe("https://news.ycombinator.com/item?id=42001");
  });

  it("automatically falls back to Tavily when Exa fails and marks Exa degraded", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("api.exa.ai")) {
        return jsonResponse({ error: "rate limited" }, 503);
      }
      if (url.includes("api.tavily.com")) {
        return jsonResponse({
          results: [
            {
              url: "https://dev.to/devops/migrating-off-datadog",
              title: "Migrating off Datadog due to $2k/mo bill",
              content:
                "Our Datadog invoice hit $2,000/mo so we are actively seeking an alternative.",
              published_date: RECENT_ISO,
              score: 0.88,
            },
            {
              url: "https://x.com/someone/status/999",
              title: "Blocked X post",
              content: "Must be dropped by domainGuard.",
              published_date: RECENT_ISO,
            },
          ],
        });
      }
      return jsonResponse({}, 404);
    });

    const connector = new ExaTavilyConnector();
    const result = await connector.fetch(
      { searchPhrases: ["datadog alternative"], now: NOW },
      {
        fetchImpl: fetchMock,
        env: { EXA_API_KEY: "test-exa", TAVILY_API_KEY: "test-tavily" },
      }
    );

    expect(result.health.status).toBe("degraded");
    expect(result.fallbackHealth?.status).toBe("ok");
    expect(result.candidates).toHaveLength(1);
    expect(result.candidates[0]?.source).toBe("tavily");
    expect(result.candidates[0]?.canonicalUrl).toBe("https://dev.to/devops/migrating-off-datadog");
  });

  it("reports skipped health when both Exa and Tavily keys are missing", async () => {
    const connector = new ExaTavilyConnector();
    const result = await connector.fetch(
      { searchPhrases: ["postgres migration pain"], now: NOW },
      { env: { EXA_API_KEY: undefined, TAVILY_API_KEY: undefined } }
    );

    expect(result.health.status).toBe("skipped");
    expect(result.fallbackHealth?.status).toBe("skipped");
    expect(result.candidates).toHaveLength(0);
  });
});

describe("HackerNewsConnector", () => {
  it("fetches Ask HN stories and comments within 90 days and strips HTML", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("tags=ask_hn")) {
        return jsonResponse({
          hits: [
            {
              objectID: "90001",
              title: "Ask HN: Best alternative to legacy billing?",
              story_text: "<p>We pay $800/mo &amp; still write manual reconciliation scripts.</p>",
              author: "founder_hn",
              created_at: RECENT_ISO,
              points: 42,
              num_comments: 19,
            },
          ],
        });
      }
      return jsonResponse({
        hits: [
          {
            objectID: "90002",
            story_title: "Billing pain",
            comment_text: "Same here &#x27;stuck&#x27; on a broken enterprise contract.",
            author: "cto_user",
            created_at: RECENT_ISO,
            points: 8,
          },
        ],
      });
    });

    const connector = new HackerNewsConnector();
    const result = await connector.fetch(
      { searchPhrases: ["legacy billing alternative"], now: NOW },
      { fetchImpl: fetchMock }
    );

    expect(result.health.status).toBe("ok");
    expect(result.candidates).toHaveLength(2);
    expect(result.candidates[0]?.excerpt).toContain("We pay $800/mo & still write manual");
    expect(result.candidates[0]?.authorPublicLink).toBe(
      "https://news.ycombinator.com/user?id=founder_hn"
    );
    expect(result.candidates[1]?.excerpt).toContain("'stuck'");
  });
});

describe("GitHubConnector", () => {
  it("parses owner/repo slugs and full GitHub URLs", () => {
    expect(parseGitHubRepoSlug("PostHog/posthog")).toEqual({ owner: "PostHog", name: "posthog" });
    expect(parseGitHubRepoSlug("https://github.com/supabase/supabase.git")).toEqual({
      owner: "supabase",
      name: "supabase",
    });
    expect(parseGitHubRepoSlug("invalid")).toBeNull();
  });

  it("fetches issues, discussions, and Competitor Abandoned Issue Graveyard", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async (_input, init) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as { query?: string };
      if (body.query?.includes("CompetitorGraveyard")) {
        return jsonResponse({
          data: {
            repository: {
              nameWithOwner: "acme/incumbent",
              isArchived: false,
              issues: {
                nodes: [
                  {
                    url: "https://github.com/acme/incumbent/issues/777",
                    title: "SSO and audit logs locked to enterprise-only",
                    bodyText:
                      "We are paying $1,200/mo and cannot get basic audit exports without upgrading to $30k/yr enterprise.",
                    createdAt: "2026-09-20T00:00:00Z",
                    updatedAt: RECENT_ISO,
                    locked: false,
                    author: { login: "devops_lead", url: "https://github.com/devops_lead" },
                    labels: { nodes: [{ name: "enterprise-only" }, { name: "wontfix" }] },
                    reactions: { totalCount: 34 },
                    comments: {
                      totalCount: 15,
                      nodes: [
                        {
                          createdAt: "2026-10-01T00:00:00Z",
                          authorAssociation: "MEMBER",
                        },
                      ],
                    },
                  },
                ],
              },
            },
          },
        });
      }

      return jsonResponse({
        data: {
          issues: {
            nodes: [
              {
                url: "https://github.com/org/repo/issues/12",
                title: "Webhook retries silently drop payloads",
                bodyText: "Had to build a custom SQS workaround because retries keep failing.",
                createdAt: RECENT_ISO,
                updatedAt: RECENT_ISO,
                locked: false,
                author: { login: "eng1", url: "https://github.com/eng1" },
                repository: { nameWithOwner: "org/repo", isArchived: false },
                comments: { totalCount: 6 },
                reactions: { totalCount: 9 },
              },
            ],
          },
          discussions: { nodes: [] },
        },
      });
    });

    const connector = new GitHubConnector();
    const result = await connector.fetch(
      {
        searchPhrases: ["webhook retries drop"],
        competitors: [{ name: "Incumbent", githubRepo: "acme/incumbent", trackGraveyard: true }],
        now: NOW,
      },
      { fetchImpl: fetchMock, env: { GITHUB_TOKEN: "ghp_testtoken" } }
    );

    expect(result.health.status).toBe("ok");
    expect(result.candidates).toHaveLength(2);
    expect(result.candidates.some((c) => c.isCompetitorGraveyard)).toBe(true);
  });

  it("skips cleanly when GITHUB_TOKEN is missing", async () => {
    const connector = new GitHubConnector();
    const result = await connector.fetch(
      { searchPhrases: ["ci flakiness"], now: NOW },
      { env: { GITHUB_TOKEN: undefined } }
    );
    expect(result.health.status).toBe("skipped");
  });
});

describe("StackExchangeConnector", () => {
  it("fetches Stack Overflow questions and forwards optional app key", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        items: [
          {
            question_id: 777001,
            title: "How to avoid pgvector memory spikes on 10M rows?",
            body: "<p>Our managed cluster costs $600/mo and still OOMs during HNSW index builds.</p>",
            link: "https://stackoverflow.com/questions/777001/pgvector-oom",
            creation_date: Math.floor(new Date(RECENT_ISO).getTime() / 1000),
            last_activity_date: Math.floor(new Date(RECENT_ISO).getTime() / 1000),
            score: 12,
            answer_count: 3,
            owner: {
              display_name: "db_arch",
              link: "https://stackoverflow.com/users/123/db_arch",
            },
          },
        ],
      })
    );

    const connector = new StackExchangeConnector();
    const result = await connector.fetch(
      { searchPhrases: ["pgvector memory spikes"], now: NOW },
      { fetchImpl: fetchMock, env: { STACK_EXCHANGE_KEY: "se-key-123" } }
    );

    expect(result.health.status).toBe("ok");
    expect(result.candidates).toHaveLength(1);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("key=se-key-123");
    expect(result.candidates[0]?.isReplyFriendlyThread).toBe(true);
  });
});

describe("fetchAllSources", () => {
  it("isolates individual connector failures and builds SourceHealthMap", async () => {
    const failingConnector: SourceConnector = {
      name: "github",
      async fetch() {
        throw new Error("boom");
      },
    };
    const okConnector: SourceConnector = {
      name: "hacker_news",
      async fetch() {
        return {
          source: "hacker_news",
          candidates: [],
          health: { source: "hacker_news", status: "ok", fetchedCount: 0, latencyMs: 5 },
        };
      },
    };

    const res = await fetchAllSources(
      { searchPhrases: ["test"] },
      { connectors: [failingConnector, okConnector] }
    );

    expect(res.sourceHealth.github?.status).toBe("failed");
    expect(res.sourceHealth.hacker_news?.status).toBe("ok");
    expect(res.sourceHealthMap.github).toBe("failed");
    expect(res.sourceHealthMap.hacker_news).toBe("ok");
  });
});
