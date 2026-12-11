import { afterEach, describe, expect, it, vi } from "vitest";
import hnSample from "./fixtures/hn-sample.json";
import { createHnFetcher, hnFetcher, stripHtml } from "../hn";
import { MAX_CANDIDATE_TEXT_LENGTH } from "../types";

const FIXED_NOW_MS = Date.UTC(2026, 11, 10, 12, 0, 0);

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createHnFetcher", () => {
  it("exposes source 'hn' and default hnFetcher instance", () => {
    expect(hnFetcher.source).toBe("hn");
    expect(typeof hnFetcher.enabled).toBe("function");
    expect(typeof hnFetcher.search).toBe("function");
  });

  it("queries Algolia HN API with numericFilters, hitsPerPage=30, and story+comment tags", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(hnSample));
    const fetcher = createHnFetcher({
      fetchImpl: fetchMock,
      pauseMs: 0,
      nowMs: () => FIXED_NOW_MS,
    });

    await fetcher.search(["invoice reconciliation"], 90);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const calledUrl = new URL(String(fetchMock.mock.calls[0]?.[0]));
    const expectedCutoff = Math.floor((FIXED_NOW_MS - 90 * 86_400_000) / 1000);

    expect(calledUrl.origin + calledUrl.pathname).toBe(
      "https://hn.algolia.com/api/v1/search"
    );
    expect(calledUrl.searchParams.get("query")).toBe("invoice reconciliation");
    expect(calledUrl.searchParams.get("tags")).toBe("(story,comment)");
    expect(calledUrl.searchParams.get("numericFilters")).toBe(
      `created_at_i>${expectedCutoff}`
    );
    expect(calledUrl.searchParams.get("hitsPerPage")).toBe("30");
  });

  it("maps story and comment hits to Candidates with clean HTML stripping and profile URLs", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(hnSample));
    const fetcher = createHnFetcher({
      fetchImpl: fetchMock,
      pauseMs: 0,
      nowMs: () => FIXED_NOW_MS,
    });

    const candidates = await fetcher.search(["invoice reconciliation"], 90);

    expect(candidates).toHaveLength(3);

    expect(candidates[0]).toEqual({
      source: "hn",
      url: "https://news.ycombinator.com/item?id=43100101",
      authorName: "alice_dev",
      authorProfileUrl: "https://news.ycombinator.com/user?id=alice_dev",
      postedAt: "2026-11-15T14:22:10.000Z",
      title: "Ask HN: Why is invoice reconciliation still so painful?",
      text:
        "Ask HN: Why is invoice reconciliation still so painful?\n\n" +
        "Every month we spend 12 hours matching Stripe payouts & bank CSVs.\n" +
        "Anyone found a reliable tool that doesn't break on partial refunds?",
    });

    expect(candidates[1]).toEqual({
      source: "hn",
      url: "https://news.ycombinator.com/item?id=43100202",
      authorName: "bob+ops",
      authorProfileUrl: "https://news.ycombinator.com/user?id=bob%2Bops",
      postedAt: "2026-11-16T09:05:00.000Z",
      title: "Ask HN: Why is invoice reconciliation still so painful?",
      text:
        "Ask HN: Why is invoice reconciliation still so painful?\n\n" +
        "We hit the exact same wall with multi-currency payouts.\n" +
        "Looked at existing tools — none handle <1% FX drift cleanly.",
    });

    expect(candidates[2]).toEqual({
      source: "hn",
      url: "https://news.ycombinator.com/item?id=43100404",
      authorName: null,
      authorProfileUrl: null,
      postedAt: "2026-11-18T18:00:00.000Z",
      title: "Flaky CI pipelines in monorepos",
      text:
        "Flaky CI pipelines in monorepos\n\n" +
        "Our team wastes 2 hours a day re-running flaky Playwright tests! “Just retry” is not a fix.",
    });
  });

  it("trims candidate text to 2,000 characters", async () => {
    const longBody = `<p>${"pain ".repeat(600)}</p>`;
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        hits: [
          {
            objectID: "9990001",
            author: "verbose_user",
            created_at: "2026-12-01T00:00:00.000Z",
            created_at_i: 1764547200,
            title: "Long post",
            story_text: longBody,
          },
        ],
      })
    );

    const fetcher = createHnFetcher({
      fetchImpl: fetchMock,
      pauseMs: 0,
      nowMs: () => FIXED_NOW_MS,
    });

    const candidates = await fetcher.search(["pain"], 30);

    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.text.length).toBe(MAX_CANDIDATE_TEXT_LENGTH);
    expect(candidates[0]?.text.startsWith("Long post\n\npain")).toBe(true);
  });

  it("deduplicates candidates by URL across multiple queries", async () => {
    const secondPage = {
      hits: [
        hnSample.hits[0],
        {
          objectID: "43100505",
          author: "dana",
          created_at: "2026-11-20T10:00:00.000Z",
          created_at_i: 1763632800,
          title: null,
          story_title: "Billing automation headaches",
          comment_text: "<p>Reconciling refunds takes forever.",
        },
      ],
    };

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse(hnSample))
      .mockResolvedValueOnce(jsonResponse(secondPage));

    const fetcher = createHnFetcher({
      fetchImpl: fetchMock,
      pauseMs: 0,
      nowMs: () => FIXED_NOW_MS,
    });

    const candidates = await fetcher.search(
      ["invoice reconciliation", "billing automation"],
      90
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(candidates).toHaveLength(4);
    expect(candidates.map((c) => c.url)).toEqual([
      "https://news.ycombinator.com/item?id=43100101",
      "https://news.ycombinator.com/item?id=43100202",
      "https://news.ycombinator.com/item?id=43100404",
      "https://news.ycombinator.com/item?id=43100505",
    ]);
  });

  it("pauses between queries but not after the last query", async () => {
    const setTimeoutSpy = vi
      .spyOn(globalThis, "setTimeout")
      .mockImplementation(((cb: () => void) => {
        cb();
        return 0 as unknown as ReturnType<typeof setTimeout>;
      }) as typeof setTimeout);

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => jsonResponse({ hits: [] }));

    const fetcher = createHnFetcher({
      fetchImpl: fetchMock,
      pauseMs: 250,
      nowMs: () => FIXED_NOW_MS,
    });

    await fetcher.search(["query one", "query two", "query three"], 30);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(setTimeoutSpy).toHaveBeenCalledTimes(2);
    expect(setTimeoutSpy).toHaveBeenNthCalledWith(1, expect.any(Function), 250);
    expect(setTimeoutSpy).toHaveBeenNthCalledWith(2, expect.any(Function), 250);
  });

  it("respects FETCHER_HN_ENABLED toggle via enabled()", () => {
    expect(createHnFetcher({ env: {} }).enabled()).toBe(true);
    expect(
      createHnFetcher({ env: { FETCHER_HN_ENABLED: "true" } }).enabled()
    ).toBe(true);
    expect(
      createHnFetcher({ env: { FETCHER_HN_ENABLED: "false" } }).enabled()
    ).toBe(false);
    expect(
      createHnFetcher({ env: { FETCHER_HN_ENABLED: "0" } }).enabled()
    ).toBe(false);
  });

  it("handles HTTP errors and network failures gracefully without crashing", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("Rate limited", { status: 429 }))
      .mockRejectedValueOnce(new Error("Network down"))
      .mockResolvedValueOnce(jsonResponse({ hits: [hnSample.hits[0]] }));

    const fetcher = createHnFetcher({
      fetchImpl: fetchMock,
      pauseMs: 0,
      nowMs: () => FIXED_NOW_MS,
    });

    const candidates = await fetcher.search(["q1", "q2", "q3"], 90);

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(warnSpy).toHaveBeenCalledTimes(2);
    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.url).toBe(
      "https://news.ycombinator.com/item?id=43100101"
    );
  });

  it("drops Show HN and Launch HN top-level stories while keeping comments and Ask HN stories", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        hits: [
          {
            objectID: "5001",
            author: "founder1",
            created_at: "2026-12-01T10:00:00.000Z",
            title: "Show HN: Yet another invoice SaaS",
            story_text: "<p>Check out our new product!</p>",
            comment_text: null,
          },
          {
            objectID: "5002",
            author: "founder2",
            created_at: "2026-12-01T11:00:00.000Z",
            title: "launch hn: Acme (YC W26) - Automated billing",
            story_text: "<p>We built Acme for finance teams.</p>",
            comment_text: null,
          },
          {
            objectID: "5003",
            author: "frustrated_user",
            created_at: "2026-12-01T12:00:00.000Z",
            title: null,
            story_title: "Show HN: Yet another invoice SaaS",
            comment_text:
              "<p>Every billing tool we tried breaks on multi-currency refunds.</p>",
          },
          {
            objectID: "5004",
            author: "ops_lead",
            created_at: "2026-12-01T13:00:00.000Z",
            title: "Ask HN: Best way to stop chasing late invoices?",
            story_text: "<p>Spending 5 hours every Friday on this.</p>",
            comment_text: null,
          },
          {
            objectID: "5005",
            author: "eng_mgr",
            created_at: "2026-12-01T14:00:00.000Z",
            title: "Why invoice reconciliation is still broken in 2026",
            story_text: null,
            comment_text: null,
          },
        ],
      })
    );

    const fetcher = createHnFetcher({
      fetchImpl: fetchMock,
      pauseMs: 0,
      nowMs: () => FIXED_NOW_MS,
    });

    const candidates = await fetcher.search(["invoice"], 90);

    expect(candidates.map((c) => c.url)).toEqual([
      "https://news.ycombinator.com/item?id=5003",
      "https://news.ycombinator.com/item?id=5004",
      "https://news.ycombinator.com/item?id=5005",
    ]);
  });

  it("returns empty array without calling fetch when queries are empty or blank", async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const fetcher = createHnFetcher({
      fetchImpl: fetchMock,
      pauseMs: 0,
      nowMs: () => FIXED_NOW_MS,
    });

    expect(await fetcher.search([], 30)).toEqual([]);
    expect(await fetcher.search(["   ", ""], 30)).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("stripHtml", () => {
  it("strips tags, preserves paragraph breaks, and decodes named and numeric entities", () => {
    const raw =
      "<p>First &amp; second<br/>Third&#x27;s &quot;quote&quot; &lt;tag&gt; &#65;</p>";
    expect(stripHtml(raw)).toBe(`First & second\nThird's "quote" <tag> A`);
  });
});
