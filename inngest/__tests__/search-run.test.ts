import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import type { ScoredCandidate } from "@/lib/ai/score";
import type { Candidate, Fetcher } from "@/lib/fetchers";
import {
  collectUniquePhrases,
  dedupeCandidatesByUrl,
  MAX_CANDIDATES_TO_SCORE,
  runSearchPipeline,
  selectCandidatesForScoring,
} from "../functions/search-run";

interface MockSupabaseState {
  searchRow: { id: string; status: string; product_text: string } | null;
  searchError: { message: string } | null;
  statementRows: Array<{ id: string; text: string; search_phrases: string[] }>;
  statementsError: { message: string } | null;
  upsertError: { message: string } | null;
  updateError: { message: string } | null;
  savedResultsError: { message: string } | null;
  draftsUpsertError: { message: string } | null;
  upsertedBatches: Array<{ rows: unknown[]; options: unknown }>;
  upsertedDrafts: Array<{ rows: unknown[]; options: unknown }>;
  searchUpdates: Array<{ values: Record<string, unknown>; id: string }>;
}

function createMockSupabase(overrides: Partial<MockSupabaseState> = {}) {
  const state: MockSupabaseState = {
    searchRow: {
      id: "search-1",
      status: "running",
      product_text: "Automated Stripe invoice reconciliation for SaaS teams",
    },
    searchError: null,
    statementRows: [
      {
        id: "ps-1",
        text: "Manual invoice reconciliation takes hours",
        search_phrases: ["manual invoice reconciliation", "reconcile invoices"],
      },
      {
        id: "ps-2",
        text: "Stripe payouts do not match accounting exports",
        search_phrases: ["Reconcile Invoices", "stripe payout mismatch", "  "],
      },
    ],
    statementsError: null,
    upsertError: null,
    updateError: null,
    savedResultsError: null,
    draftsUpsertError: null,
    upsertedBatches: [],
    upsertedDrafts: [],
    searchUpdates: [],
    ...overrides,
  };

  const client = {
    from(table: string) {
      if (table === "searches") {
        return {
          select() {
            return {
              eq() {
                return {
                  maybeSingle: async () => ({
                    data: state.searchRow,
                    error: state.searchError,
                  }),
                };
              },
            };
          },
          update(values: Record<string, unknown>) {
            return {
              eq: async (_col: string, id: string) => {
                state.searchUpdates.push({ values, id });
                return { error: state.updateError };
              },
            };
          },
        };
      }

      if (table === "problem_statements") {
        return {
          select() {
            return {
              eq() {
                return {
                  eq() {
                    return {
                      order: async () => ({
                        data: state.statementRows,
                        error: state.statementsError,
                      }),
                    };
                  },
                };
              },
            };
          },
        };
      }

      if (table === "results") {
        return {
          upsert: async (rows: unknown[], options: unknown) => {
            state.upsertedBatches.push({ rows, options });
            return { error: state.upsertError };
          },
          select() {
            return {
              eq: async () => {
                if (state.savedResultsError) {
                  return { data: null, error: state.savedResultsError };
                }
                let idx = 0;
                const saved = state.upsertedBatches.flatMap((batch) =>
                  batch.rows.map((row) => {
                    idx += 1;
                    return {
                      id: `result-${idx}`,
                      ...(row as Record<string, unknown>),
                    };
                  })
                );
                return { data: saved, error: null };
              },
            };
          },
        };
      }

      if (table === "drafts") {
        return {
          upsert: async (rows: unknown[], options: unknown) => {
            state.upsertedDrafts.push({ rows, options });
            return { error: state.draftsUpsertError };
          },
        };
      }

      throw new Error(`Unexpected table: ${table}`);
    },
  };

  return {
    client: client as unknown as SupabaseClient,
    state,
  };
}

function makeCandidate(overrides: Partial<Candidate> = {}): Candidate {
  return {
    source: "hn",
    url: "https://news.ycombinator.com/item?id=1",
    authorName: "alice",
    authorProfileUrl: "https://news.ycombinator.com/user?id=alice",
    postedAt: "2026-11-01T12:00:00.000Z",
    title: "Reconciling Stripe payouts is painful",
    text: "We spend 5 hours every week reconciling Stripe payouts manually.",
    ...overrides,
  };
}

function makeScored(
  candidate: Candidate,
  overrides: Partial<Omit<ScoredCandidate, "candidate">> = {}
): ScoredCandidate {
  return {
    candidate,
    is_match: true,
    pain_score: 5,
    who: "company",
    company_name: "Acme",
    problem_statement_id: "ps-1",
    quote: "spend 5 hours every week reconciling Stripe payouts manually",
    reason: "Actively losing time every week on manual reconciliation.",
    ...overrides,
  };
}

describe("collectUniquePhrases", () => {
  it("deduplicates trimmed phrases case-insensitively and ignores blanks", () => {
    const phrases = collectUniquePhrases([
      { search_phrases: ["  invoice sync ", "stripe payout", ""] },
      { search_phrases: ["INVOICE SYNC", "   ", "payout mismatch"] },
    ]);
    expect(phrases).toEqual([
      "invoice sync",
      "stripe payout",
      "payout mismatch",
    ]);
  });
});

describe("dedupeCandidatesByUrl", () => {
  it("keeps the first candidate per trimmed URL and drops empty URLs", () => {
    const first = makeCandidate({
      url: " https://example.com/post-1 ",
      source: "hn",
    });
    const duplicate = makeCandidate({
      url: "https://example.com/post-1",
      source: "web",
    });
    const second = makeCandidate({
      url: "https://example.com/post-2",
      source: "github",
    });
    const empty = makeCandidate({ url: "   " });

    const deduped = dedupeCandidatesByUrl([first, duplicate, empty, second]);
    expect(deduped).toHaveLength(2);
    expect(deduped[0]).toMatchObject({
      url: "https://example.com/post-1",
      source: "hn",
    });
    expect(deduped[1]).toMatchObject({
      url: "https://example.com/post-2",
      source: "github",
    });
  });
});

describe("runSearchPipeline", () => {
  it("runs enabled fetchers in parallel, dedupes by URL, scores, persists, and computes verdict", async () => {
    const { client, state } = createMockSupabase();
    const fixedNow = new Date("2026-12-10T00:00:00.000Z");

    const sharedUrl = "https://github.com/org/repo/issues/42";
    const hnCand1 = makeCandidate({
      source: "hn",
      url: "https://news.ycombinator.com/item?id=101",
      postedAt: "2026-10-15T00:00:00.000Z",
    });
    const hnCandDup = makeCandidate({
      source: "hn",
      url: sharedUrl,
      postedAt: "2026-10-10T00:00:00.000Z",
    });
    const ghCandDup = makeCandidate({
      source: "github",
      url: sharedUrl,
      postedAt: "2026-10-10T00:00:00.000Z",
    });
    const ghCand2 = makeCandidate({
      source: "github",
      url: "https://github.com/org/repo/issues/43",
      postedAt: "2026-09-01T00:00:00.000Z",
    });
    const ghCand3 = makeCandidate({
      source: "github",
      url: "https://github.com/org/repo/issues/44",
      postedAt: "2026-08-01T00:00:00.000Z",
    });
    const ghCand4 = makeCandidate({
      source: "github",
      url: "https://github.com/org/repo/issues/45",
      postedAt: "2026-07-01T00:00:00.000Z",
    });
    const ghCandOld = makeCandidate({
      source: "github",
      url: "https://github.com/org/repo/issues/1",
      postedAt: "2024-01-01T00:00:00.000Z",
    });

    const hnSearch = vi.fn().mockResolvedValue([hnCand1, hnCandDup]);
    const ghSearch = vi
      .fn()
      .mockResolvedValue([ghCandDup, ghCand2, ghCand3, ghCand4, ghCandOld]);

    const fetchers: Fetcher[] = [
      { source: "hn", enabled: () => true, search: hnSearch },
      { source: "github", enabled: () => true, search: ghSearch },
    ];

    const scoreMock = vi.fn().mockImplementation(async ({ candidates }) =>
      candidates.map((c: Candidate, idx: number) =>
        makeScored(c, {
          pain_score: idx === 0 ? 5 : 4,
          is_match: true,
        })
      )
    );

    const draftsMock = vi.fn().mockResolvedValue([]);

    const result = await runSearchPipeline("search-1", {
      supabaseAdmin: client,
      getFetchers: () => fetchers,
      scoreCandidates: scoreMock,
      generateMessageDrafts: draftsMock,
      now: () => fixedNow,
    });

    expect(hnSearch).toHaveBeenCalledWith(
      [
        "manual invoice reconciliation",
        "reconcile invoices",
        "stripe payout mismatch",
      ],
      365
    );
    expect(ghSearch).toHaveBeenCalledWith(
      [
        "manual invoice reconciliation",
        "reconcile invoices",
        "stripe payout mismatch",
      ],
      365
    );

    // 7 raw candidates -> 6 unique URLs
    expect(scoreMock).toHaveBeenCalledTimes(1);
    expect(scoreMock.mock.calls[0][0].candidates).toHaveLength(6);

    // Persisted via upsert on search_id,url
    expect(state.upsertedBatches).toHaveLength(1);
    expect(state.upsertedBatches[0].options).toEqual({
      onConflict: "search_id,url",
    });
    expect(state.upsertedBatches[0].rows).toHaveLength(6);

    // 5 recent strong matches + 1 old (>365d) -> strongCount = 5 -> verdict = "maybe"
    expect(result).toEqual({
      searchId: "search-1",
      status: "done",
      verdict: "maybe",
      strongCount: 5,
      candidateCount: 6,
      scoredCount: 6,
    });

    expect(state.searchUpdates).toEqual([
      {
        id: "search-1",
        values: {
          verdict: "maybe",
          strong_count: 5,
          status: "done",
        },
      },
    ]);
  });

  it("continues when one fetcher fails and still persists results from healthy fetchers", async () => {
    const { client, state } = createMockSupabase();
    const logger = {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };

    const goodCandidate = makeCandidate({
      source: "stackexchange",
      url: "https://stackoverflow.com/questions/999",
      postedAt: "2026-11-20T00:00:00.000Z",
    });

    const failingFetcher: Fetcher = {
      source: "hn",
      enabled: () => true,
      search: vi.fn().mockRejectedValue(new Error("Algolia 503")),
    };
    const healthyFetcher: Fetcher = {
      source: "stackexchange",
      enabled: () => true,
      search: vi.fn().mockResolvedValue([goodCandidate]),
    };

    const scoreMock = vi
      .fn()
      .mockResolvedValue([makeScored(goodCandidate, { pain_score: 5 })]);

    const result = await runSearchPipeline("search-1", {
      supabaseAdmin: client,
      getFetchers: () => [failingFetcher, healthyFetcher],
      scoreCandidates: scoreMock,
      generateMessageDrafts: vi.fn().mockResolvedValue([]),
      now: () => new Date("2026-12-10T00:00:00.000Z"),
      logger,
    });

    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(result.status).toBe("done");
    expect(result.verdict).toBe("rethink");
    expect(result.strongCount).toBe(1);
    expect(state.upsertedBatches).toHaveLength(1);
    expect(state.searchUpdates).toEqual([
      {
        id: "search-1",
        values: {
          verdict: "rethink",
          strong_count: 1,
          status: "done",
        },
      },
    ]);
  });

  it("marks search as failed when an unrecoverable error occurs during scoring", async () => {
    const { client, state } = createMockSupabase();
    const logger = {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };

    const fetcher: Fetcher = {
      source: "hn",
      enabled: () => true,
      search: vi.fn().mockResolvedValue([makeCandidate()]),
    };
    const scoreMock = vi.fn().mockRejectedValue(new Error("Anthropic outage"));

    await expect(
      runSearchPipeline("search-1", {
        supabaseAdmin: client,
        getFetchers: () => [fetcher],
        scoreCandidates: scoreMock,
        logger,
      })
    ).rejects.toThrow("Anthropic outage");

    expect(state.searchUpdates).toEqual([
      {
        id: "search-1",
        values: { status: "failed" },
      },
    ]);
  });

  it("marks search as failed when persisting scored results fails", async () => {
    const { client, state } = createMockSupabase({
      upsertError: { message: "connection reset" },
    });
    const logger = {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };

    const candidate = makeCandidate();
    const fetcher: Fetcher = {
      source: "hn",
      enabled: () => true,
      search: vi.fn().mockResolvedValue([candidate]),
    };
    const scoreMock = vi.fn().mockResolvedValue([makeScored(candidate)]);

    await expect(
      runSearchPipeline("search-1", {
        supabaseAdmin: client,
        getFetchers: () => [fetcher],
        scoreCandidates: scoreMock,
        logger,
      })
    ).rejects.toThrow("Failed to persist scored results");

    expect(state.searchUpdates).toEqual([
      {
        id: "search-1",
        values: { status: "failed" },
      },
    ]);
  });

  it("generates and upserts message drafts for top strong results", async () => {
    const { client, state } = createMockSupabase();
    const fixedNow = new Date("2026-12-10T00:00:00.000Z");

    const strongCand = makeCandidate({
      source: "hn",
      url: "https://news.ycombinator.com/item?id=501",
      postedAt: "2026-11-15T00:00:00.000Z",
    });
    const weakCand = makeCandidate({
      source: "github",
      url: "https://github.com/org/repo/issues/502",
      postedAt: "2026-11-15T00:00:00.000Z",
    });

    const fetcher: Fetcher = {
      source: "hn",
      enabled: () => true,
      search: vi.fn().mockResolvedValue([strongCand, weakCand]),
    };

    const scoreMock = vi.fn().mockResolvedValue([
      makeScored(strongCand, { pain_score: 5, is_match: true }),
      makeScored(weakCand, { pain_score: 2, is_match: true }),
    ]);

    const draftsMock = vi.fn().mockResolvedValue([
      {
        resultId: "result-1",
        message: "Saw your HN note on Stripe reconciliation. Want a quick demo?",
      },
    ]);

    const result = await runSearchPipeline("search-1", {
      supabaseAdmin: client,
      getFetchers: () => [fetcher],
      scoreCandidates: scoreMock,
      generateMessageDrafts: draftsMock,
      now: () => fixedNow,
    });

    expect(result.status).toBe("done");
    expect(draftsMock).toHaveBeenCalledTimes(1);
    expect(draftsMock).toHaveBeenCalledWith({
      productText: "Automated Stripe invoice reconciliation for SaaS teams",
      results: [
        expect.objectContaining({
          id: "result-1",
          source: "hn",
        }),
      ],
    });
    expect(state.upsertedDrafts).toHaveLength(1);
    expect(state.upsertedDrafts[0]).toEqual({
      options: { onConflict: "result_id" },
      rows: [
        {
          result_id: "result-1",
          message:
            "Saw your HN note on Stripe reconciliation. Want a quick demo?",
          updated_at: "2026-12-10T00:00:00.000Z",
        },
      ],
    });
  });

  it("still marks search done when draft generation fails", async () => {
    const { client, state } = createMockSupabase();
    const fixedNow = new Date("2026-12-10T00:00:00.000Z");
    const logger = {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };

    const strongCand = makeCandidate({
      source: "hn",
      url: "https://news.ycombinator.com/item?id=601",
      postedAt: "2026-11-15T00:00:00.000Z",
    });

    const fetcher: Fetcher = {
      source: "hn",
      enabled: () => true,
      search: vi.fn().mockResolvedValue([strongCand]),
    };

    const scoreMock = vi
      .fn()
      .mockResolvedValue([makeScored(strongCand, { pain_score: 5 })]);
    const draftsMock = vi
      .fn()
      .mockRejectedValue(new Error("Draft generation timed out"));

    const result = await runSearchPipeline("search-1", {
      supabaseAdmin: client,
      getFetchers: () => [fetcher],
      scoreCandidates: scoreMock,
      generateMessageDrafts: draftsMock,
      now: () => fixedNow,
      logger,
    });

    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      searchId: "search-1",
      status: "done",
      verdict: "rethink",
      strongCount: 1,
      candidateCount: 1,
      scoredCount: 1,
    });
    expect(state.searchUpdates).toEqual([
      {
        id: "search-1",
        values: {
          verdict: "rethink",
          strong_count: 1,
          status: "done",
        },
      },
    ]);
  });

  it("caps deduped candidates passed to scoreCandidates at MAX_CANDIDATES_TO_SCORE (60), keeping the newest", async () => {
    expect(MAX_CANDIDATES_TO_SCORE).toBe(60);

    const { client } = createMockSupabase();
    const manyCandidates = Array.from({ length: 85 }, (_, index) =>
      makeCandidate({
        url: `https://news.ycombinator.com/item?id=${index + 1}`,
        postedAt: new Date(Date.UTC(2026, 0, 1) + index * 86_400_000).toISOString(),
      })
    );

    const selected = selectCandidatesForScoring(manyCandidates);
    expect(selected).toHaveLength(60);
    expect(selected[0]?.url).toBe("https://news.ycombinator.com/item?id=85");
    expect(selected[59]?.url).toBe("https://news.ycombinator.com/item?id=26");

    const fetcher: Fetcher = {
      source: "hn",
      enabled: () => true,
      search: vi.fn().mockResolvedValue(manyCandidates),
    };
    const scoreMock = vi.fn().mockResolvedValue([]);

    const result = await runSearchPipeline("search-1", {
      supabaseAdmin: client,
      getFetchers: () => [fetcher],
      scoreCandidates: scoreMock,
      generateMessageDrafts: vi.fn().mockResolvedValue([]),
      now: () => new Date("2026-12-10T00:00:00.000Z"),
    });

    expect(scoreMock).toHaveBeenCalledTimes(1);
    const passedCandidates = scoreMock.mock.calls[0]?.[0]?.candidates as Candidate[];
    expect(passedCandidates).toHaveLength(60);
    expect(passedCandidates[0]?.url).toBe("https://news.ycombinator.com/item?id=85");
    expect(result.candidateCount).toBe(85);
  });
});
