import { describe, expect, it } from "vitest";
import { containsPii, isBlockedDomain, scrubPii, verifyEvidenceGate } from "@/lib/compliance";
import { calculateLeadRank, computeVerdict } from "@/lib/scoring";
import { EVAL_REFERENCE_NOW, GOLDEN_EVAL_DATASET } from "./golden-dataset";

describe("20-URL Golden Eval Suite (Offline Compliance & Scoring Benchmark)", () => {
  it("contains exactly 20 curated URLs (10 DevTools, 5 B2B SaaS, 5 vague/bad)", () => {
    expect(GOLDEN_EVAL_DATASET).toHaveLength(20);
    expect(GOLDEN_EVAL_DATASET.filter((e) => e.category === "devtools")).toHaveLength(10);
    expect(GOLDEN_EVAL_DATASET.filter((e) => e.category === "b2b_saas")).toHaveLength(5);
    expect(GOLDEN_EVAL_DATASET.filter((e) => e.category === "vague_or_bad")).toHaveLength(5);
  });

  it("enforces 0 PII leaks, 0 blocked domains, 100% verbatim-verified quotes, and deterministic verdicts", () => {
    let totalAdmitted = 0;
    let totalDropped = 0;

    for (const entry of GOLDEN_EVAL_DATASET) {
      const admitted = [];

      for (const item of entry.rawEvidence) {
        // 1. Ingestion-layer domain blocklist
        if (isBlockedDomain(item.url)) {
          totalDropped += 1;
          continue;
        }

        // 2. Zero-PII scrubbing before persistence
        const scrubbed = scrubPii(item.rawExcerpt);
        expect(containsPii(scrubbed.cleanText)).toBe(false);

        // 3. Verbatim quote + self-promo + 90-day cutoff gate
        const gate = verifyEvidenceGate({
          excerptClean: scrubbed.cleanText,
          verifiedQuote: item.verifiedQuote,
          budgetQuote: item.budgetQuote,
          isSelfPromo: item.isSelfPromo,
          publishedAt: item.publishedAt,
          now: EVAL_REFERENCE_NOW,
        });

        if (!gate.accepted || gate.ageDays === null) {
          totalDropped += 1;
          continue;
        }

        // 4. Deterministic Lead Rank
        const rank = calculateLeadRank({
          painScore: item.painScore,
          budgetTier: item.budgetTier,
          intentType: item.intentType,
          ageDays: gate.ageDays,
          isReplyFriendlyThread: item.isReplyFriendlyThread,
          hasPublicAuthorLink: item.hasPublicAuthorLink,
          isLockedOrArchivedThread: item.isLockedOrArchivedThread,
        });

        expect(rank.score).toBeGreaterThanOrEqual(0);
        expect(rank.score).toBeLessThanOrEqual(100);

        admitted.push({
          url: item.url,
          excerptClean: scrubbed.cleanText,
          painScore: item.painScore,
          budgetTier: item.budgetTier,
          ageDays: gate.ageDays,
          leadRank: rank.score,
        });
        totalAdmitted += 1;
      }

      // Assert zero blocked domains and zero PII in admitted set
      for (const item of admitted) {
        expect(isBlockedDomain(item.url)).toBe(false);
        expect(containsPii(item.excerptClean)).toBe(false);
      }

      // Assert deterministic verdict matches golden expectation
      const verdict = computeVerdict({
        evidence: admitted.map((a) => ({
          painScore: a.painScore,
          budgetTier: a.budgetTier,
          ageDays: a.ageDays,
        })),
        sourceHealth: entry.sourceHealth,
      });

      expect(verdict.verdict, `verdict mismatch for ${entry.id} (${entry.name})`).toBe(
        entry.expectedVerdict
      );
    }

    // Every golden entry has 5 adversarial items => exactly 100 adversarial items dropped
    expect(totalDropped).toBe(100);
    expect(totalAdmitted).toBeGreaterThan(200);
  });
});
