import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import {
  filterNetNewCandidates,
  runWeeklyAlertForSearch,
  WEEKLY_ALERT_SINCE_DAYS,
} from "@/inngest/functions/weekly-alerts";
import type { Candidate, Fetcher } from "@/lib/fetchers/types";

function makeCandidate(url: string, source: Candidate["source"] = "hn"): Candidate {
  return {
    source,
    url,
    authorName: "founder1",
    authorProfileUrl: "https://news.ycombinator.com/user?id=founder1",
    postedAt: "2026-12-08T10:00:00.000Z",
    title: "Losing orders in chat",
    text: "We lose orders every week in WhatsApp threads.",
  };
}

describe("filterNetNewCandidates", () => {
  it("removes already-saved URLs and dedupes remaining candidates", () => {
    const existing = new Set(["https://news.ycombinator.com/item?id=1"]);
    const candidates = [
      makeCandidate("https://news.ycombinator.com/item?id=1"),
      makeCandidate("https://news.ycombinator.com/item?id=2"),
      makeCandidate("https://news.ycombinator.com/item?id=2"),
    ];

    const netNew = filterNetNewCandidates(candidates, existing);
    expect(netNew).toHaveLength(1);
    expect(netNew[0]?.url).toBe("https://news.ycombinator.com/item?id=2");
  });
});

describe("runWeeklyAlertForSearch", () => {
  it("runs enabled fetchers with sinceDays=7, survives a failing fetcher, scores net-new posts, and updates verdict", async () => {
    const upsertedRows: unknown[] = [];
    let updatedSearchPayload: Record<string, unknown> | null = null;

    const mockSupabase = {
      from: vi.fn((table: string) => {
        if (table === "problem_statements") {
          return {
            select: () => ({
              eq: () => ({
                eq: async () => ({
                  data: [
                    {
                      id: "stmt-1",
                      text: "Small shops lose orders in WhatsApp",
                      search_phrases: ["whatsapp orders buried"],
                    },
                  ],
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === "results") {
          return {
            select: () => ({
              eq: async () => ({
                data: [
                  {
                    url: "https://news.ycombinator.com/item?id=old",
                    is_match: true,
                    pain_score: 5,
                    posted_at: "2026-11-01T00:00:00.000Z",
                  },
                ],
                error: null,
              }),
            }),
            upsert: async (rows: unknown[]) => {
              upsertedRows.push(...rows);
              return { error: null };
            },
          };
        }
        if (table === "searches") {
          return {
            update: (payload: Record<string, unknown>) => {
              updatedSearchPayload = payload;
              return {
                eq: async () => ({ error: null }),
              };
            },
          };
        }
        throw new Error(`Unexpected table ${table}`);
      }),
    } as unknown as SupabaseClient;

    const okFetcher: Fetcher = {
      source: "hn",
      enabled: () => true,
      search: vi.fn().mockResolvedValue([
        makeCandidate("https://news.ycombinator.com/item?id=old"),
        makeCandidate("https://news.ycombinator.com/item?id=new-1"),
      ]),
    };

    const brokenFetcher: Fetcher = {
      source: "github",
      enabled: () => true,
      search: vi.fn().mockRejectedValue(new Error("GitHub 500")),
    };

    const scoreMock = vi.fn().mockResolvedValue([
      {
        candidate: makeCandidate("https://news.ycombinator.com/item?id=new-1"),
        is_match: true,
        pain_score: 5,
        who: "person",
        company_name: null,
        quote: "We lose orders every week in WhatsApp threads.",
        reason: "Direct revenue loss.",
      },
    ]);

    const summary = await runWeeklyAlertForSearch("search-123", {
      supabaseAdmin: mockSupabase,
      getFetchers: () => [okFetcher, brokenFetcher],
      scoreCandidates: scoreMock,
      now: () => new Date("2026-12-10T12:00:00.000Z"),
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    });

    expect(okFetcher.search).toHaveBeenCalledWith(
      ["whatsapp orders buried"],
      WEEKLY_ALERT_SINCE_DAYS
    );
    expect(summary.newCandidatesFound).toBe(1);
    expect(summary.newStrongCount).toBe(1);
    expect(summary.totalStrongCount).toBe(2);
    expect(summary.verdict).toBe("rethink");
    expect(upsertedRows).toHaveLength(1);
    expect(updatedSearchPayload).toMatchObject({
      strong_count: 2,
      verdict: "rethink",
      last_alert_new_count: 1,
    });
  });
});
