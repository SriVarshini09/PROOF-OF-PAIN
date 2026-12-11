import { describe, expect, it, vi } from "vitest";
import sampleResponse from "./fixtures/exa-sample.json";
import { MAX_CANDIDATE_TEXT_LENGTH } from "../types";
import { BLOCKED_DOMAINS } from "../websearch";
import {
  buildExaComplaintQuery,
  createExaFetcher,
  EXA_HIGHLIGHTS_NUM_SENTENCES,
  EXA_HIGHLIGHTS_QUERY,
  EXA_NUM_RESULTS,
  EXA_SEARCH_URL,
  isListicleTitle,
} from "../exa";

function makeJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("exaFetcher", () => {
  it("toggles enabled() based on EXA_API_KEY and FETCHER_EXA_ENABLED", () => {
    expect(createExaFetcher({ env: {} }).enabled()).toBe(false);
    expect(createExaFetcher({ env: { EXA_API_KEY: "   " } }).enabled()).toBe(
      false
    );
    expect(
      createExaFetcher({ env: { EXA_API_KEY: "exa-test-key" } }).enabled()
    ).toBe(true);
    expect(
      createExaFetcher({
        env: { EXA_API_KEY: "exa-test-key", FETCHER_EXA_ENABLED: "true" },
      }).enabled()
    ).toBe(true);
    expect(
      createExaFetcher({
        env: { EXA_API_KEY: "exa-test-key", FETCHER_EXA_ENABLED: "1" },
      }).enabled()
    ).toBe(true);
    expect(
      createExaFetcher({
        env: { EXA_API_KEY: "exa-test-key", FETCHER_EXA_ENABLED: "false" },
      }).enabled()
    ).toBe(false);
    expect(
      createExaFetcher({
        env: { EXA_API_KEY: "exa-test-key", FETCHER_EXA_ENABLED: "FALSE" },
      }).enabled()
    ).toBe(false);
    expect(
      createExaFetcher({
        env: { EXA_API_KEY: "exa-test-key", FETCHER_EXA_ENABLED: " 0 " },
      }).enabled()
    ).toBe(false);
  });

  it("wraps bare phrases in first-person complaint framing via buildExaComplaintQuery", () => {
    expect(buildExaComplaintQuery("form builder paywall submissions")).toBe(
      'Here is a forum thread, community post, or user review where someone complains and asks for help or an alternative because: "form builder paywall submissions"'
    );
    expect(buildExaComplaintQuery("  invoice reconciliation pain  ")).toBe(
      'Here is a forum thread, community post, or user review where someone complains and asks for help or an alternative because: "invoice reconciliation pain"'
    );
    expect(buildExaComplaintQuery("   ")).toBe("");
  });

  it("identifies obvious SEO listicle titles surgically without dropping real complaints", () => {
    expect(isListicleTitle("Best Free Online Form Builders in 2026")).toBe(true);
    expect(isListicleTitle("10 Best Form Builders for Small Teams")).toBe(true);
    expect(isListicleTitle("The 7 best invoice tools compared")).toBe(true);
    expect(isListicleTitle("Top 15 CRM Alternatives in 2026")).toBe(true);
    expect(isListicleTitle("The Top 10 Project Management Tools")).toBe(true);
    expect(isListicleTitle("12 Top Form Builders")).toBe(true);

    expect(
      isListicleTitle(
        "Frustrated with Typeform paywalls — what is the best alternative?"
      )
    ).toBe(false);
    expect(
      isListicleTitle(
        "Spending 6 hours every Friday reconciling Stripe and QuickBooks invoices"
      )
    ).toBe(false);
    expect(isListicleTitle(null)).toBe(false);
    expect(isListicleTitle("   ")).toBe(false);
  });

  it("sends x-api-key header, neural search config, framed query, startPublishedDate, excludeDomains, and highlights contents options", async () => {
    const fixedNow = Date.parse("2026-12-10T12:00:00.000Z");
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(makeJsonResponse(sampleResponse));

    const fetcher = createExaFetcher({
      fetchImpl: fetchMock,
      nowMs: () => fixedNow,
      env: { EXA_API_KEY: "exa-secret-key" },
    });

    const results = await fetcher.search(["invoice reconciliation pain"], 30);

    expect(fetcher.source).toBe("web");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(EXA_SEARCH_URL);
    expect(init?.method).toBe("POST");
    expect(init?.headers).toEqual({
      "x-api-key": "exa-secret-key",
      "Content-Type": "application/json",
    });

    const parsedBody = JSON.parse(String(init?.body)) as Record<
      string,
      unknown
    >;
    expect(parsedBody).toEqual({
      query: buildExaComplaintQuery("invoice reconciliation pain"),
      type: "neural",
      numResults: EXA_NUM_RESULTS,
      startPublishedDate: new Date(fixedNow - 30 * 86_400_000).toISOString(),
      excludeDomains: [...BLOCKED_DOMAINS],
      contents: {
        text: { maxCharacters: MAX_CANDIDATE_TEXT_LENGTH },
        highlights: {
          query: EXA_HIGHLIGHTS_QUERY,
          numSentences: EXA_HIGHLIGHTS_NUM_SENTENCES,
        },
      },
    });
    expect(EXA_HIGHLIGHTS_NUM_SENTENCES).toBe(4);
    expect(parsedBody.excludeDomains).toEqual(
      expect.arrayContaining([
        "reddit.com",
        "linkedin.com",
        "x.com",
        "twitter.com",
      ])
    );

    expect(results).toHaveLength(2);
    expect(results[0]).toEqual({
      source: "web",
      url: "https://community.indiehackers.com/post/manual-invoice-reconciliation-pain-123",
      authorName: "Maya Chen",
      authorProfileUrl: null,
      postedAt: "2026-11-28T14:20:00.000Z",
      title:
        "Spending 6 hours every Friday reconciling Stripe and QuickBooks invoices",
      text:
        "Spending 6 hours every Friday reconciling Stripe and QuickBooks invoices\n\nWe process around 400 B2B invoices a month and every Friday our ops team manually matches wire transfers to Stripe payouts in spreadsheets. Looking for a lightweight tool that flags mismatches automatically.",
    });
    expect(results[1]).toEqual({
      source: "web",
      url: "https://forum.accountingops.io/t/automate-multi-currency-payouts/884",
      authorName: null,
      authorProfileUrl: null,
      postedAt: "2026-11-30T09:15:00.000Z",
      title: "Looking for an alternative to manual CSV payout matching",
      text:
        "Looking for an alternative to manual CSV payout matching\n\nOur finance lead wastes half a day exporting bank CSVs and matching them by hand.\nHas anyone found a reliable alternative that supports multi-currency payouts?",
    });
  });

  it("deduplicates candidates by URL across multiple queries", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        makeJsonResponse({
          results: [
            {
              url: "https://forum.example.com/posts/1",
              title: "First hit",
              author: "Alice",
              publishedDate: "2026-12-01T00:00:00.000Z",
              text: "Pain description one.",
            },
          ],
        })
      )
      .mockResolvedValueOnce(
        makeJsonResponse({
          results: [
            {
              url: "https://forum.example.com/posts/1",
              title: "Duplicate hit",
              author: "Alice",
              publishedDate: "2026-12-01T00:00:00.000Z",
              text: "Duplicate pain description.",
            },
            {
              url: "https://forum.example.com/posts/2",
              title: null,
              author: "Bob",
              publishedDate: "2026-12-02T00:00:00.000Z",
              text: "Pain description two.",
            },
          ],
        })
      );

    const fetcher = createExaFetcher({
      fetchImpl: fetchMock,
      env: { EXA_API_KEY: "exa-test-key" },
    });

    const results = await fetcher.search(["query one", "query two"], 14);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(results.map((c) => c.url)).toEqual([
      "https://forum.example.com/posts/1",
      "https://forum.example.com/posts/2",
    ]);
    expect(results[1]?.title).toBeNull();
    expect(results[1]?.text).toBe("Pain description two.");
  });

  it("prefers highlights before full text and trims combined candidate text to MAX_CANDIDATE_TEXT_LENGTH (2000 chars)", async () => {
    const longBody = "a".repeat(2500);
    const complaintHighlight =
      "We hit the 10-submission paywall mid-campaign and need a cheaper alternative.";
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      makeJsonResponse({
        results: [
          {
            url: "https://forum.example.com/long-thread",
            title: "Long forum thread",
            author: "Writer",
            publishedDate: "2026-12-05T00:00:00.000Z",
            highlights: [complaintHighlight],
            text: longBody,
          },
        ],
      })
    );

    const fetcher = createExaFetcher({
      fetchImpl: fetchMock,
      env: { EXA_API_KEY: "exa-test-key" },
    });

    const results = await fetcher.search(["long pain"], 30);
    expect(results).toHaveLength(1);
    expect(results[0]?.text.length).toBe(MAX_CANDIDATE_TEXT_LENGTH);
    expect(results[0]?.text).toContain("Long forum thread");
    expect(results[0]?.text).toContain(complaintHighlight);
    expect(
      results[0]?.text.startsWith(
        `Long forum thread\n\n${complaintHighlight}\n\n`
      )
    ).toBe(true);
  });

  it("filters out obvious SEO listicle titles while preserving real complaints", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      makeJsonResponse({
        results: [
          {
            url: "https://vendor.example.com/best-form-builders-2026",
            title: "Best Free Online Form Builders in 2026",
            author: "Marketing Team",
            publishedDate: "2026-12-01T00:00:00.000Z",
            text: "Compare the top form builders for your business.",
          },
          {
            url: "https://blog.example.com/10-best-form-tools",
            title: "10 Best Form Builders for Startups",
            author: "SEO Writer",
            publishedDate: "2026-12-02T00:00:00.000Z",
            text: "Here are 10 form tools.",
          },
          {
            url: "https://review.example.com/top-15-alternatives",
            title: "Top 15 Form Builder Alternatives",
            author: "Editorial",
            publishedDate: "2026-12-03T00:00:00.000Z",
            text: "Roundup of tools.",
          },
          {
            url: "https://community.example.com/t/typeform-paywall/42",
            title: "Sick of form builder paywalls — what is the best alternative?",
            author: "Alex",
            publishedDate: "2026-12-04T00:00:00.000Z",
            highlights: [
              "We got locked out of responses after 10 submissions and need an alternative.",
            ],
            text: "Full thread body.",
          },
        ],
      })
    );

    const fetcher = createExaFetcher({
      fetchImpl: fetchMock,
      env: { EXA_API_KEY: "exa-test-key" },
    });

    const results = await fetcher.search(["form builder paywall submissions"], 90);
    expect(results).toHaveLength(1);
    expect(results[0]?.url).toBe(
      "https://community.example.com/t/typeform-paywall/42"
    );
  });

  it("handles non-OK HTTP responses and network errors gracefully with console.warn", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("rate limited", { status: 429 }))
      .mockRejectedValueOnce(new Error("ECONNRESET"))
      .mockResolvedValueOnce(
        makeJsonResponse({
          results: [
            {
              url: "https://community.example.org/recovered",
              title: "Recovered post",
              author: "Sam",
              publishedDate: "2026-12-06T00:00:00.000Z",
              text: "Still collected after earlier errors.",
            },
          ],
        })
      );

    const fetcher = createExaFetcher({
      fetchImpl: fetchMock,
      env: { EXA_API_KEY: "exa-test-key" },
    });

    const results = await fetcher.search(["q1", "q2", "q3"], 30);
    expect(results).toHaveLength(1);
    expect(results[0]?.url).toBe("https://community.example.org/recovered");
    expect(warnSpy).toHaveBeenCalledTimes(2);
    warnSpy.mockRestore();
  });

  it("returns empty array without calling fetch when queries are empty or EXA_API_KEY is missing", async () => {
    const fetchMock = vi.fn<typeof fetch>();

    const fetcherWithKey = createExaFetcher({
      fetchImpl: fetchMock,
      env: { EXA_API_KEY: "exa-test-key" },
    });
    expect(await fetcherWithKey.search([], 30)).toEqual([]);
    expect(await fetcherWithKey.search(["  ", ""], 30)).toEqual([]);

    const fetcherWithoutKey = createExaFetcher({
      fetchImpl: fetchMock,
      env: {},
    });
    expect(await fetcherWithoutKey.search(["valid query"], 30)).toEqual([]);

    expect(fetchMock).not.toHaveBeenCalled();
  });
});
