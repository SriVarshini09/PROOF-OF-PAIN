import { describe, expect, it, vi } from "vitest";
import sampleResponse from "./fixtures/stackexchange-sample.json";
import {
  createStackExchangeFetcher,
  decodeHtmlEntities,
  extractFallbackKeywords,
  STACKEXCHANGE_SITES,
  stackExchangeFetcher,
  stripHtml,
} from "../stackexchange";
import { MAX_CANDIDATE_TEXT_LENGTH } from "../types";

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("stackExchangeFetcher", () => {
  it("exposes source 'stackexchange' and respects FETCHER_STACKEXCHANGE_ENABLED", () => {
    expect(stackExchangeFetcher.source).toBe("stackexchange");

    const enabledDefault = createStackExchangeFetcher({ env: {} });
    expect(enabledDefault.enabled()).toBe(true);

    const enabledExplicit = createStackExchangeFetcher({
      env: { FETCHER_STACKEXCHANGE_ENABLED: "true" },
    });
    expect(enabledExplicit.enabled()).toBe(true);

    const disabledFalse = createStackExchangeFetcher({
      env: { FETCHER_STACKEXCHANGE_ENABLED: "false" },
    });
    expect(disabledFalse.enabled()).toBe(false);

    const disabledZero = createStackExchangeFetcher({
      env: { FETCHER_STACKEXCHANGE_ENABLED: "0" },
    });
    expect(disabledZero.enabled()).toBe(false);
  });

  it("queries all 4 sites with expected v2.3 search/advanced query params including key", async () => {
    const fixedNowMs = Date.UTC(2026, 11, 10, 12, 0, 0);
    const sinceDays = 30;
    const expectedFromDate = Math.floor(
      (fixedNowMs - sinceDays * 24 * 60 * 60 * 1000) / 1000
    );

    const requestedUrls: URL[] = [];
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(typeof input === "string" ? input : input.toString());
      requestedUrls.push(url);
      if (url.searchParams.get("site") === "stackoverflow") {
        return makeJsonResponse(sampleResponse);
      }
      return makeJsonResponse({
        items: [],
        has_more: false,
        quota_max: 10000,
        quota_remaining: 9980,
      });
    });

    const sleepMs = vi.fn<(ms: number) => Promise<void>>(async () => {});
    const fetcher = createStackExchangeFetcher({
      fetchImpl,
      sleepMs,
      nowMs: () => fixedNowMs,
      env: { STACKEXCHANGE_KEY: "test-se-key-123" },
    });

    const results = await fetcher.search(["stripe webhook"], sinceDays);

    expect(fetchImpl).toHaveBeenCalledTimes(4);
    expect(requestedUrls.map((u) => u.searchParams.get("site"))).toEqual([
      ...STACKEXCHANGE_SITES,
    ]);

    for (const url of requestedUrls) {
      expect(url.origin + url.pathname).toBe(
        "https://api.stackexchange.com/2.3/search/advanced"
      );
      expect(url.searchParams.get("q")).toBe("stripe webhook");
      expect(url.searchParams.get("fromdate")).toBe(String(expectedFromDate));
      expect(url.searchParams.get("pagesize")).toBe("20");
      expect(url.searchParams.get("order")).toBe("desc");
      expect(url.searchParams.get("sort")).toBe("relevance");
      expect(url.searchParams.get("filter")).toBe("withbody");
      expect(url.searchParams.get("key")).toBe("test-se-key-123");
    }

    expect(sleepMs).not.toHaveBeenCalled();
    expect(results).toHaveLength(2);
    expect(results[0]).toEqual({
      source: "stackexchange",
      url: "https://stackoverflow.com/questions/79100234/stripe-webhook-idempotency-retries",
      authorName: "Maya O'Connor",
      authorProfileUrl: "https://stackoverflow.com/users/412901/maya-oconnor",
      postedAt: new Date(1733011200 * 1000).toISOString(),
      title: 'Handling "duplicate" Stripe webhooks & retries in Node.js\'s API routes',
      text: [
        'Handling "duplicate" Stripe webhooks & retries in Node.js\'s API routes',
        "We're seeing duplicate invoice charges when POST /api/webhooks times out. if (retries < 3 && status >= 500) { retry(); } Is there a standard pattern — beyond checking event.id—that prevents race conditions?",
      ].join("\n\n"),
    });
    expect(results[1]?.authorName).toBe("Devon & Co");
  });

  it("omits key param when STACKEXCHANGE_KEY is absent", async () => {
    const fetchImpl = vi.fn<typeof fetch>(async () =>
      makeJsonResponse({ items: [], quota_remaining: 250 })
    );

    const fetcher = createStackExchangeFetcher({
      fetchImpl,
      env: {},
    });

    await fetcher.search(["invoicing pain"], 14);

    expect(fetchImpl).toHaveBeenCalledTimes(4);
    for (const [input] of fetchImpl.mock.calls) {
      const url = new URL(typeof input === "string" ? input : input.toString());
      expect(url.searchParams.has("key")).toBe(false);
    }
  });

  it("deduplicates candidates by url across sites and queries and trims text to 2000 chars", async () => {
    const longBody = `<p>${"x".repeat(2500)}</p>`;
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(typeof input === "string" ? input : input.toString());
      const site = url.searchParams.get("site");
      const query = url.searchParams.get("q");

      if (site === "stackoverflow") {
        return makeJsonResponse(sampleResponse);
      }

      if (site === "softwarerecs" && query === "second query") {
        return makeJsonResponse({
          items: [
            sampleResponse.items[0],
            {
              link: "https://softwarerecs.stackexchange.com/questions/999/long-post",
              title: "Need a <b>lightweight</b> CRM",
              body: longBody,
              creation_date: 1733270400,
              owner: {},
            },
          ],
          quota_remaining: 9900,
        });
      }

      return makeJsonResponse({ items: [], quota_remaining: 9900 });
    });

    const fetcher = createStackExchangeFetcher({ fetchImpl, env: {} });
    const results = await fetcher.search(
      ["first query", "second query"],
      90
    );

    expect(fetchImpl).toHaveBeenCalledTimes(8);
    expect(results).toHaveLength(3);
    expect(results.map((r) => r.url)).toEqual([
      "https://stackoverflow.com/questions/79100234/stripe-webhook-idempotency-retries",
      "https://stackoverflow.com/questions/79100511/postgres-rls-slow-joins",
      "https://softwarerecs.stackexchange.com/questions/999/long-post",
    ]);

    const longCandidate = results[2];
    expect(longCandidate?.authorName).toBeNull();
    expect(longCandidate?.authorProfileUrl).toBeNull();
    expect(longCandidate?.title).toBe("Need a lightweight CRM");
    expect(longCandidate?.text.length).toBe(MAX_CANDIDATE_TEXT_LENGTH);
  });

  it("waits backoff * 1000 ms via sleepMs before the next request", async () => {
    const callLog: string[] = [];
    let callIndex = 0;

    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(typeof input === "string" ? input : input.toString());
      const site = url.searchParams.get("site") ?? "";
      callLog.push(`fetch:${site}`);
      callIndex += 1;

      if (callIndex === 1) {
        return makeJsonResponse({
          items: [],
          backoff: 5,
          quota_remaining: 500,
        });
      }
      if (callIndex === 3) {
        return makeJsonResponse({
          items: [],
          backoff: 2,
          quota_remaining: 498,
        });
      }
      return makeJsonResponse({
        items: [],
        quota_remaining: 497,
      });
    });

    const sleepMs = vi.fn<(ms: number) => Promise<void>>(async (ms) => {
      callLog.push(`sleep:${ms}`);
    });

    const fetcher = createStackExchangeFetcher({
      fetchImpl,
      sleepMs,
      env: {},
    });

    await fetcher.search(["rate limit"], 7);

    expect(sleepMs).toHaveBeenCalledTimes(2);
    expect(sleepMs).toHaveBeenNthCalledWith(1, 5000);
    expect(sleepMs).toHaveBeenNthCalledWith(2, 2000);
    expect(callLog).toEqual([
      "fetch:stackoverflow",
      "sleep:5000",
      "fetch:superuser",
      "fetch:webapps",
      "sleep:2000",
      "fetch:softwarerecs",
    ]);
  });

  it("stops issuing further requests immediately when quota_remaining is 0", async () => {
    let calls = 0;
    const fetchImpl = vi.fn<typeof fetch>(async () => {
      calls += 1;
      if (calls === 1) {
        return makeJsonResponse({
          items: [sampleResponse.items[0]],
          quota_remaining: 1,
        });
      }
      return makeJsonResponse({
        items: [sampleResponse.items[1]],
        backoff: 10,
        quota_remaining: 0,
      });
    });

    const sleepMs = vi.fn<(ms: number) => Promise<void>>(async () => {});
    const fetcher = createStackExchangeFetcher({
      fetchImpl,
      sleepMs,
      env: {},
    });

    const results = await fetcher.search(["query one", "query two"], 30);

    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(sleepMs).not.toHaveBeenCalled();
    expect(results).toHaveLength(2);
  });

  it("runs a single 2-keyword fallback search when a 3+ word query returns 0 items on a site", async () => {
    expect(extractFallbackKeywords("stripe webhook")).toBeNull();
    expect(
      extractFallbackKeywords("how to fix slow postgres query in production")
    ).toBe("postgres production");

    const requestedQueries: Array<{ site: string | null; q: string | null }> =
      [];
    const fetchImpl = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(typeof input === "string" ? input : input.toString());
      const site = url.searchParams.get("site");
      const q = url.searchParams.get("q");
      requestedQueries.push({ site, q });

      if (site === "stackoverflow" && q === "postgres production") {
        return makeJsonResponse({
          items: [sampleResponse.items[0]],
          quota_remaining: 9900,
        });
      }
      if (site === "superuser" && q === "how to fix slow postgres query in production") {
        return makeJsonResponse({
          items: [sampleResponse.items[1]],
          quota_remaining: 9899,
        });
      }
      return makeJsonResponse({ items: [], quota_remaining: 9898 });
    });

    const fetcher = createStackExchangeFetcher({
      fetchImpl,
      sleepMs: vi.fn(async () => {}),
      env: {},
    });

    const results = await fetcher.search(
      ["how to fix slow postgres query in production"],
      30
    );

    // stackoverflow (0 -> fallback), superuser (1 -> no fallback), webapps (0 -> fallback), softwarerecs (0 -> fallback) = 7 calls
    expect(requestedQueries).toEqual([
      { site: "stackoverflow", q: "how to fix slow postgres query in production" },
      { site: "stackoverflow", q: "postgres production" },
      { site: "superuser", q: "how to fix slow postgres query in production" },
      { site: "webapps", q: "how to fix slow postgres query in production" },
      { site: "webapps", q: "postgres production" },
      { site: "softwarerecs", q: "how to fix slow postgres query in production" },
      { site: "softwarerecs", q: "postgres production" },
    ]);
    expect(results).toHaveLength(2);
  });

  it("returns empty array for empty or blank queries without calling fetch", async () => {
    const fetchImpl = vi.fn<typeof fetch>();
    const fetcher = createStackExchangeFetcher({ fetchImpl, env: {} });

    expect(await fetcher.search([], 30)).toEqual([]);
    expect(await fetcher.search(["   ", ""], 30)).toEqual([]);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("HTML stripping and entity decoding", () => {
  it("strips tags before decoding entities so code snippets keep angle brackets", () => {
    const html =
      "<p>Use <code>&lt;Component prop=&quot;a&quot; /&gt;</code> &amp; check <code>a &lt; b</code></p>";
    expect(stripHtml(html)).toBe(
      'Use <Component prop="a" /> & check a < b'
    );
  });

  it("decodes named, decimal, and hex entities without double-decoding", () => {
    expect(decodeHtmlEntities("&#39;hello&#x27; &amp;lt;tag&amp;gt;")).toBe(
      "'hello' &lt;tag&gt;"
    );
  });
});
