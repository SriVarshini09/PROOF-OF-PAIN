import { describe, expect, it } from "vitest";
import {
  buildCalibrationModel,
  calculateCalibratedLeadRank,
  type ConversationOutcomeSample,
} from "./calibratedRank";
import { calculateLeadRank } from "./leadRank";

describe("Reply-Calibrated Lead Ranking", () => {
  const sampleLead = {
    source: "hacker_news",
    painScore: 4,
    budgetTier: "active_spend" as const,
    intentType: "seeking_alternative" as const,
    ageDays: 10,
    isReplyFriendlyThread: true,
    hasPublicAuthorLink: true,
  };

  it("falls back cleanly to baseline calculateLeadRank on cold start (< minSamples)", () => {
    const fewSamples: ConversationOutcomeSample[] = Array.from({ length: 6 }, () => ({
      source: "hacker_news",
      budgetTier: "active_spend",
      intentType: "seeking_alternative",
      status: "paid",
    }));

    const model = buildCalibrationModel(fewSamples, { minSamples: 10 });
    expect(model.isCalibrated).toBe(false);
    expect(model.totalContactedSamples).toBe(6);

    const baseline = calculateLeadRank(sampleLead);
    const calibrated = calculateCalibratedLeadRank(sampleLead, model);
    expect(calibrated.calibrationApplied).toBe(false);
    expect(calibrated.calibrationOffset).toBe(0);
    expect(calibrated.score).toBe(baseline.score);
  });

  it("boosts high-converting buckets and penalizes low-converting buckets within [-10, +10] and clamps to [0, 100]", () => {
    const samples: ConversationOutcomeSample[] = [
      // 12 winning HN active_spend + seeking_alternative leads
      ...Array.from({ length: 6 }, () => ({
        source: "hacker_news",
        budgetTier: "active_spend" as const,
        intentType: "seeking_alternative" as const,
        status: "paid" as const,
      })),
      ...Array.from({ length: 4 }, () => ({
        source: "hacker_news",
        budgetTier: "active_spend" as const,
        intentType: "seeking_alternative" as const,
        status: "call_booked" as const,
      })),
      ...Array.from({ length: 2 }, () => ({
        source: "hacker_news",
        budgetTier: "active_spend" as const,
        intentType: "seeking_alternative" as const,
        status: "replied" as const,
      })),
      // 12 non-converting Exa none + venting leads
      ...Array.from({ length: 12 }, () => ({
        source: "exa",
        budgetTier: "none" as const,
        intentType: "venting" as const,
        status: "not_a_fit" as const,
      })),
      // Uncontacted 'new' rows must be ignored
      ...Array.from({ length: 5 }, () => ({
        source: "exa",
        budgetTier: "none" as const,
        intentType: "venting" as const,
        status: "new" as const,
      })),
    ];

    const model = buildCalibrationModel(samples, { minSamples: 10, maxOffset: 10 });
    expect(model.isCalibrated).toBe(true);
    expect(model.totalContactedSamples).toBe(24);

    // High-converting bucket gets positive bounded boost
    const boosted = calculateCalibratedLeadRank(sampleLead, model);
    expect(boosted.calibrationApplied).toBe(true);
    expect(boosted.calibrationOffset).toBeGreaterThan(0);
    expect(boosted.calibrationOffset).toBeLessThanOrEqual(10);
    expect(boosted.score).toBe(Math.min(100, boosted.baselineScore + boosted.calibrationOffset));

    // Low-converting bucket gets negative bounded penalty
    const penalized = calculateCalibratedLeadRank(
      {
        source: "exa",
        painScore: 4,
        budgetTier: "none",
        intentType: "venting",
        ageDays: 20,
        isReplyFriendlyThread: false,
        hasPublicAuthorLink: false,
      },
      model
    );
    expect(penalized.calibrationApplied).toBe(true);
    expect(penalized.calibrationOffset).toBeLessThan(0);
    expect(penalized.calibrationOffset).toBeGreaterThanOrEqual(-10);
    expect(penalized.score).toBe(
      Math.max(0, penalized.baselineScore + penalized.calibrationOffset)
    );

    // Clamping check at upper bound 100
    const maxed = calculateCalibratedLeadRank(
      {
        ...sampleLead,
        painScore: 5,
        ageDays: 1,
      },
      model
    );
    expect(maxed.score).toBe(100);
  });
});
