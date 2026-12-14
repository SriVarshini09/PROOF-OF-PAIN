import { describe, expect, it, vi } from "vitest";
import {
  AtlassianMarketplaceConnector,
  ChromeWebStoreConnector,
  ShopifyAppStoreConnector,
  WordPressPluginConnector,
  fetchAllSources,
} from "./index";

describe("v1.5 Non-Social Marketplace Review Connectors", () => {
  const now = new Date("2026-12-14T12:00:00.000Z");
  const recentIso = new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000).toISOString();
  const staleIso = new Date(now.getTime() - 120 * 24 * 60 * 60 * 1000).toISOString();

  it("ChromeWebStoreConnector filters 1-3 stars, enforces 90-day cutoff, and scrubs PII", async () => {
    const mockFetch = vi.fn().mockImplementation(
      () =>
        new Response(
          JSON.stringify({
            reviews: [
              {
                id: "r1",
                rating: 2,
                text: "Paying $29/mo and sync breaks daily. Reach me at bob@secretcorp.com or 415-555-0199.",
                author: "bob_dev",
                publishedAt: recentIso,
              },
              {
                id: "r2",
                rating: 5,
                text: "Love this extension, works great!",
                author: "fan_user",
                publishedAt: recentIso,
              },
              {
                id: "r3",
                rating: 1,
                text: "Stale review from 120 days ago that must be dropped.",
                author: "old_user",
                publishedAt: staleIso,
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
    );

    const connector = new ChromeWebStoreConnector();
    const res = await connector.fetch(
      {
        searchPhrases: [],
        marketplaceTargets: { chromeWebStoreIds: ["aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"] },
        now,
      },
      { fetchImpl: mockFetch as unknown as typeof fetch }
    );

    expect(res.health.status).toBe("ok");
    expect(res.candidates).toHaveLength(1);
    expect(res.candidates[0]!.source).toBe("marketplace");
    expect(res.candidates[0]!.excerpt).not.toContain("bob@secretcorp.com");
    expect(res.candidates[0]!.excerpt).not.toContain("415-555-0199");
    expect(res.candidates[0]!.metadata?.rating).toBe(2);
  });

  it("ShopifyAppStoreConnector filters 1-3 stars and reports degraded health on partial failure", async () => {
    const mockFetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes("broken-app")) {
        return new Response("upstream error", { status: 503 });
      }
      return new Response(
        JSON.stringify({
          reviews: [
            {
              id: 101,
              rating: 1,
              body: "Billing doubled to $199/mo and checkout sync dropped 40 orders this week.",
              merchant: "MerchantCo",
              created_at: recentIso,
            },
            {
              id: 102,
              rating: 4,
              body: "Four star review should be ignored by 1-3 star filter.",
              merchant: "HappyCo",
              created_at: recentIso,
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });

    const connector = new ShopifyAppStoreConnector();
    const res = await connector.fetch(
      {
        searchPhrases: [],
        marketplaceTargets: { shopifyAppSlugs: ["good-app", "broken-app"] },
        now,
      },
      { fetchImpl: mockFetch as unknown as typeof fetch }
    );

    expect(res.health.status).toBe("degraded");
    expect(res.health.error).toContain("broken-app: HTTP 503");
    expect(res.candidates).toHaveLength(1);
    expect(res.candidates[0]!.excerpt).toContain("Billing doubled");
  });

  it("WordPressPluginConnector parses RSS 1-3 star reviews and drops 5-star & stale entries", async () => {
    const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <channel>
    <item>
      <title>Broke our WooCommerce checkout (1 star)</title>
      <link>https://wordpress.org/support/topic/broke-checkout-1/</link>
      <pubDate>${new Date(recentIso).toUTCString()}</pubDate>
      <dc:creator>store_owner</dc:creator>
      <description><![CDATA[Paid $149/yr for Pro and the latest update crashed checkout. Email admin@store.io for logs.]]></description>
    </item>
    <item>
      <title>Great plugin (5 stars)</title>
      <link>https://wordpress.org/support/topic/great-5/</link>
      <pubDate>${new Date(recentIso).toUTCString()}</pubDate>
      <dc:creator>happy_wp</dc:creator>
      <description><![CDATA[Everything works smoothly.]]></description>
    </item>
    <item>
      <title>Old bug (2 stars)</title>
      <link>https://wordpress.org/support/topic/old-bug-2/</link>
      <pubDate>${new Date(staleIso).toUTCString()}</pubDate>
      <dc:creator>old_wp</dc:creator>
      <description><![CDATA[Old review past 90 days.]]></description>
    </item>
  </channel>
</rss>`;

    const mockFetch = vi
      .fn()
      .mockImplementation(
        () => new Response(rss, { status: 200, headers: { "Content-Type": "application/rss+xml" } })
      );

    const connector = new WordPressPluginConnector();
    const res = await connector.fetch(
      {
        searchPhrases: [],
        marketplaceTargets: { wordpressPluginSlugs: ["sample-woo-sync"] },
        now,
      },
      { fetchImpl: mockFetch as unknown as typeof fetch }
    );

    expect(res.health.status).toBe("ok");
    expect(res.candidates).toHaveLength(1);
    expect(res.candidates[0]!.excerpt).not.toContain("admin@store.io");
    expect(res.candidates[0]!.metadata?.rating).toBe(1);
  });

  it("AtlassianMarketplaceConnector queries REST API v2, filters 1-3 stars, and skips when no targets", async () => {
    const connector = new AtlassianMarketplaceConnector();

    const skipped = await connector.fetch({ searchPhrases: [], now });
    expect(skipped.health.status).toBe("skipped");
    expect(skipped.candidates).toHaveLength(0);

    const mockFetch = vi.fn().mockImplementation(
      () =>
        new Response(
          JSON.stringify({
            _embedded: {
              reviews: [
                {
                  id: 501,
                  stars: 2,
                  review:
                    "Paying $800/mo on Jira Cloud and export timeouts hit every sprint review.",
                  date: recentIso,
                  helpfulVotes: 5,
                  _embedded: { author: { name: "jira_admin" } },
                  _links: { alternate: { href: "/apps/12345/my-app/reviews#501" } },
                },
                {
                  id: 502,
                  stars: 5,
                  review: "Five star review ignored.",
                  date: recentIso,
                },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
    );

    const res = await connector.fetch(
      {
        searchPhrases: [],
        marketplaceTargets: { atlassianAppKeys: ["com.example.jira-app"] },
        now,
      },
      { fetchImpl: mockFetch as unknown as typeof fetch }
    );

    expect(res.health.status).toBe("ok");
    expect(res.candidates).toHaveLength(1);
    expect(res.candidates[0]!.canonicalUrl).toBe(
      "https://marketplace.atlassian.com/apps/12345/my-app/reviews"
    );
    expect(res.candidates[0]!.metadata?.rating).toBe(2);
  });

  it("fetchAllSources opts into marketplace connectors when marketplaceTargets are provided", async () => {
    const mockFetch = vi.fn().mockImplementation((url: string) => {
      if (url.includes("marketplace.atlassian.com")) {
        return new Response(
          JSON.stringify({
            _embedded: {
              reviews: [
                {
                  id: 777,
                  stars: 1,
                  review: "Pricing jumped 2x and support stopped replying to enterprise tickets.",
                  date: recentIso,
                },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ hits: [], items: [], results: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const result = await fetchAllSources(
      {
        searchPhrases: ["jira pricing"],
        marketplaceTargets: { atlassianAppKeys: ["com.example.app"] },
        now,
      },
      {
        fetchImpl: mockFetch as unknown as typeof fetch,
        env: {},
      }
    );

    expect(result.sourceHealth.atlassian_marketplace?.status).toBe("ok");
    expect(result.sourceHealth.chrome_web_store?.status).toBe("skipped");
    expect(result.candidates.some((c) => c.source === "marketplace")).toBe(true);
  });
});
