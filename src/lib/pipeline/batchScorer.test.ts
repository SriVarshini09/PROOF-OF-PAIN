import { describe, expect, it } from "vitest";
import type { PrefilteredCandidate } from "./prefilter";
import { runProgressiveBatchScoring, type BatchScoredItem } from "./batchScorer";

const NOW = new Date("2026-12-13T12:00:00Z");

function makePrefiltered(
  index: number,
  overrides: Partial<PrefilteredCandidate> = {}
): PrefilteredCandidate {
  const url = `https://news.ycombinator.com/item?id=${index + 1}`;
  const excerpt = `Candidate ${index}: We are paying $350/mo for a brittle deploy tool and urgently seeking an alternative.`;
  return {
    source: "hacker_news",
    url,
    canonicalUrl: url,
    title: `Deploy pain #${index}`,
    titleClean: `Deploy pain #${index}`,
    excerpt,
    excerptClean: excerpt,
    authorHandle: `dev_${index}`,
    authorPublicLink: `https://news.ycombinator.com/user?id=dev_${index}`,
    publishedAt: "2026-12-10T10:00:00Z",
    problemStatementId: null,
    isReplyFriendlyThread: true,
    isLockedOrArchivedThread: false,
    engagementScore: 20,
    ageDays: 3,
    intentPreRank: 60,
    piiRedactionsCount: 0,
    embedding: null,
    ...overrides,
  };
}

describe("runProgressiveBatchScoring", () => {
  it("runs Batch 1 first and streams it before Batches 2..N run in parallel", async () => {
    const candidates = Array.from({ length: 5 }, (_, i) => makePrefiltered(i));
    const events: string[] = [];

    const result = await runProgressiveBatchScoring(
      candidates,
      {
        productName: "DeployFast",
        problemStatements: [{ id: "p1", statement: "Brittle deploy tools" }],
        now: NOW,
      },
      {
        batchSize: 2,
        scorer: async (batch, _ctx, batchIndex) => {
          events.push(`score-start-${batchIndex}`);
          return batch.map((c, idx) => ({
            candidateIndex: idx,
            problemStatementId: "p1",
            verifiedQuote: "paying $350/mo for a brittle deploy tool",
            painScore: 5,
            budgetTier: "active_spend",
            budgetQuote: "paying $350/mo",
            intentType: "seeking_alternative",
            isSelfPromo: false,
          }));
        },
        onBatchVerified: async (items, stats) => {
          events.push(`persisted-${stats.batchIndex}-count-${items.length}`);
        },
      }
    );

    // Batch 0 must finish scoring AND persist before Batch 1 or 2 even starts
    expect(events[0]).toBe("score-start-0");
    expect(events[1]).toBe("persisted-0-count-2");
    expect(events.slice(2)).toContain("score-start-1");
    expect(events.slice(2)).toContain("score-start-2");

    expect(result.verified).toHaveLength(5);
    expect(result.verified[0]?.leadRank).toBeGreaterThanOrEqual(90);
  });

  it("drops hallucinated quotes, unverified budget quotes, self-promo, and >90d posts", async () => {
    const candidates = [
      makePrefiltered(0), // valid
      makePrefiltered(1), // hallucinated verifiedQuote
      makePrefiltered(2), // hallucinated budgetQuote
      makePrefiltered(3), // self-promo
      makePrefiltered(4, { publishedAt: "2026-01-01T00:00:00Z", ageDays: 340 }), // >90d
    ];

    const mockedScores: BatchScoredItem[] = [
      {
        candidateIndex: 0,
        verifiedQuote: "paying $350/mo for a brittle deploy tool",
        painScore: 5,
        budgetTier: "active_spend",
        budgetQuote: "paying $350/mo",
        intentType: "seeking_alternative",
        isSelfPromo: false,
      },
      {
        candidateIndex: 1,
        verifiedQuote: "This quote was completely invented by the LLM",
        painScore: 5,
        budgetTier: "none",
        budgetQuote: null,
        intentType: "venting",
        isSelfPromo: false,
      },
      {
        candidateIndex: 2,
        verifiedQuote: "urgently seeking an alternative",
        painScore: 4,
        budgetTier: "active_spend",
        budgetQuote: "paying $9,999/mo (hallucinated)",
        intentType: "seeking_alternative",
        isSelfPromo: false,
      },
      {
        candidateIndex: 3,
        verifiedQuote: "paying $350/mo for a brittle deploy tool",
        painScore: 5,
        budgetTier: "active_spend",
        budgetQuote: "paying $350/mo",
        intentType: "seeking_alternative",
        isSelfPromo: true,
      },
      {
        candidateIndex: 4,
        verifiedQuote: "paying $350/mo for a brittle deploy tool",
        painScore: 5,
        budgetTier: "active_spend",
        budgetQuote: "paying $350/mo",
        intentType: "seeking_alternative",
        isSelfPromo: false,
      },
    ];

    const result = await runProgressiveBatchScoring(
      candidates,
      { productName: "DeployFast", problemStatements: [], now: NOW },
      {
        batchSize: 20,
        scorer: async () => mockedScores,
      }
    );

    expect(result.verified).toHaveLength(1);
    expect(result.verified[0]?.candidate.canonicalUrl).toBe(
      "https://news.ycombinator.com/item?id=1"
    );
    expect(result.batchStats[0]?.droppedCount).toBe(4);
    expect(result.batchStats[0]?.dropReasons.unverified_quote).toBe(1);
    expect(result.batchStats[0]?.dropReasons.unverified_budget_quote).toBe(1);
    expect(result.batchStats[0]?.dropReasons.self_promotion).toBe(1);
    expect(result.batchStats[0]?.dropReasons.older_than_90_days).toBe(1);
  });

  it("surfaces late batch failures so the worker can retry instead of publishing a false verdict", async () => {
    await expect(
      runProgressiveBatchScoring(
        [makePrefiltered(0), makePrefiltered(1)],
        { productName: "DeployFast", problemStatements: [], now: NOW },
        {
          batchSize: 1,
          scorer: async (_batch, _context, index) => {
            if (index === 1) throw new Error("scoring unavailable");
            return [];
          },
        }
      )
    ).rejects.toThrow("scoring unavailable");
  });
});
