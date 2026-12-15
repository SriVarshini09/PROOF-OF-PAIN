import { describe, expect, it, vi } from "vitest";
import {
  clusterPainThemes,
  computeFundedRatio,
  groupEvidenceByCosine,
  type ClusterableEvidenceItem,
} from "./painClusters";

function makeItem(overrides: Partial<ClusterableEvidenceItem>): ClusterableEvidenceItem {
  return {
    id: "ev-1",
    verifiedQuote: "Our Datadog bill tripled to $4,500/month and alerts are still noisy.",
    excerptClean: "Our Datadog bill tripled to $4,500/month and alerts are still noisy.",
    painScore: 4,
    budgetTier: "active_spend",
    leadRank: 80,
    embedding: null,
    ...overrides,
  };
}

describe("painClusters", () => {
  it("filters out items with painScore < 3 and clusters by embedding cosine similarity", () => {
    const items: ClusterableEvidenceItem[] = [
      makeItem({ id: "ev-low", painScore: 2, embedding: [1, 0, 0] }),
      makeItem({ id: "ev-a1", painScore: 5, leadRank: 90, embedding: [0.99, 0.1, 0] }),
      makeItem({ id: "ev-a2", painScore: 4, leadRank: 85, embedding: [0.98, 0.15, 0] }),
      makeItem({ id: "ev-b1", painScore: 4, leadRank: 75, embedding: [0, 0.1, 0.99] }),
    ];

    const groups = groupEvidenceByCosine(items, { similarityThreshold: 0.8 });
    expect(groups).toHaveLength(2);
    expect(groups[0]!.map((i) => i.id)).toEqual(["ev-a1", "ev-a2"]);
    expect(groups[1]!.map((i) => i.id)).toEqual(["ev-b1"]);
  });

  it("computes fundedRatio accurately across active_spend, workaround, and none", () => {
    const ratio = computeFundedRatio([
      { budgetTier: "active_spend" },
      { budgetTier: "workaround" },
      { budgetTier: "none" },
    ]);
    expect(ratio).toBeCloseTo(0.667, 3);
    expect(computeFundedRatio([])).toBe(0);
  });

  it("labels clusters via injected Haiku labeler and attaches fundedRatio", async () => {
    const labeler = vi.fn().mockResolvedValue([
      {
        clusterIndex: 0,
        label: "Runaway Observability Spend",
        summary:
          "Teams paying $3k+/mo for incumbents are actively evaluating lower-cost replacements.",
      },
      {
        clusterIndex: 1,
        label: "Manual Migration Scripts",
        summary: "Engineers lose days maintaining brittle internal migration glue.",
      },
    ]);

    const clusters = await clusterPainThemes(
      [
        makeItem({ id: "a1", budgetTier: "active_spend", embedding: [1, 0] }),
        makeItem({ id: "a2", budgetTier: "none", embedding: [0.99, 0.05] }),
        makeItem({ id: "b1", budgetTier: "workaround", embedding: [0, 1] }),
      ],
      {
        productName: "TraceLite",
        similarityThreshold: 0.8,
        labeler,
      }
    );

    expect(labeler).toHaveBeenCalledTimes(1);
    expect(clusters).toHaveLength(2);
    expect(clusters[0]!.label).toBe("Runaway Observability Spend");
    expect(clusters[0]!.evidenceIds).toEqual(["a1", "a2"]);
    expect(clusters[0]!.fundedRatio).toBe(0.5);
    expect(clusters[1]!.label).toBe("Manual Migration Scripts");
    expect(clusters[1]!.fundedRatio).toBe(1);
  });
});
