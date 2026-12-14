import { describe, expect, it, vi } from "vitest";
import { runHomepageAudit, sanitizeAuditCitations, type AuditEvidenceQuote } from "./homepageAudit";

const SAMPLE_EVIDENCE: AuditEvidenceQuote[] = [
  {
    id: "ev-valid-1",
    verifiedQuote: "We spend $2,400/mo on Datadog and still miss edge cold-start spikes.",
    budgetQuote: "We spend $2,400/mo on Datadog",
    budgetTier: "active_spend",
    painScore: 5,
    intentType: "seeking_alternative",
    leadRank: 92,
  },
  {
    id: "ev-valid-2",
    verifiedQuote: "Alert routing rules take 4 hours a week to babysit.",
    budgetQuote: null,
    budgetTier: "workaround",
    painScore: 4,
    intentType: "venting",
    leadRank: 74,
  },
];

describe("homepageAudit", () => {
  it("returns null when rawHomepageMd is empty or no Pain >= 4 evidence exists", async () => {
    const noHomepage = await runHomepageAudit({
      productName: "TraceLite",
      rawHomepageMd: "   ",
      evidence: SAMPLE_EVIDENCE,
    });
    expect(noHomepage).toBeNull();

    const lowPainOnly = await runHomepageAudit({
      productName: "TraceLite",
      rawHomepageMd: "# Next-gen telemetry synergy platform",
      evidence: [{ ...SAMPLE_EVIDENCE[0]!, painScore: 3 }],
    });
    expect(lowPainOnly).toBeNull();
  });

  it("strips invalid evidenceItemIds and drops items with zero verified citations", () => {
    const validIds = new Set(["ev-valid-1", "ev-valid-2"]);
    const result = sanitizeAuditCitations(
      {
        mismatches: [
          {
            homepageCopy: "Unified AI observability synergy",
            buyerLanguage: "miss edge cold-start spikes",
            explanation: "Homepage uses vague jargon instead of cold-start latency language.",
            evidenceItemIds: ["ev-valid-1", "ev-hallucinated-999", "ev-valid-1"],
          },
          {
            homepageCopy: "Hallucinated diff",
            buyerLanguage: "Invented quote",
            explanation: "Should be dropped completely.",
            evidenceItemIds: ["ev-nonexistent"],
          },
        ],
        heroRewrites: [
          {
            headline: "Catch edge cold-start spikes without a $2,400/mo bill",
            subheadline:
              "Drop-in observability for serverless teams leaving overpriced incumbents.",
            rationale: "Directly mirrors verified spend and pain quotes.",
            evidenceItemIds: ["ev-valid-1", "ev-fake"],
          },
        ],
        objections: [
          {
            objection: "Migration risk from Datadog",
            suggestedResponse: "Provide OpenTelemetry one-line collector swap.",
            evidenceItemIds: ["ev-valid-1"],
          },
          {
            objection: "Alert fatigue",
            suggestedResponse: "Ship opinionated alert templates out of the box.",
            evidenceItemIds: ["ev-valid-2"],
          },
          {
            objection: "Team onboarding time",
            suggestedResponse: "Import existing dashboards automatically.",
            evidenceItemIds: ["ev-valid-1"],
          },
          {
            objection: "Fourth objection should be capped to top 3",
            suggestedResponse: "Capped.",
            evidenceItemIds: ["ev-valid-2"],
          },
        ],
      },
      validIds
    );

    expect(result.mismatches).toHaveLength(1);
    expect(result.mismatches[0]!.evidenceItemIds).toEqual(["ev-valid-1"]);
    expect(result.heroRewrites[0]!.evidenceItemIds).toEqual(["ev-valid-1"]);
    expect(result.objections).toHaveLength(3);
    expect(result.droppedCitationCount).toBe(3);
    expect(result.droppedItemCount).toBe(1);
  });

  it("runs end-to-end with mocked Sonnet generator and sanitizes citations", async () => {
    const generator = vi.fn().mockResolvedValue({
      mismatches: [
        {
          homepageCopy: "Enterprise telemetry fabric",
          buyerLanguage: "spend $2,400/mo on Datadog and still miss edge cold-start spikes",
          explanation: "Replace abstract fabric jargon with concrete spend & cold-start pain.",
          evidenceItemIds: ["ev-valid-1", "ev-bogus"],
        },
      ],
      heroRewrites: [
        {
          headline: "Cut observability spend in half without missing cold-start spikes",
          subheadline: "Built for teams tired of babysitting alert routing rules 4 hours a week.",
          rationale: "Grounded in top 2 verified quotes.",
          evidenceItemIds: ["ev-valid-1", "ev-valid-2"],
        },
      ],
      objections: [
        {
          objection: "Switching dashboards is painful",
          suggestedResponse: "Auto-import Datadog JSON monitors in 2 minutes.",
          evidenceItemIds: ["ev-valid-1"],
        },
      ],
    });

    const audit = await runHomepageAudit(
      {
        productName: "TraceLite",
        rawHomepageMd: "# Enterprise telemetry fabric for modern teams",
        evidence: SAMPLE_EVIDENCE,
      },
      { generator }
    );

    expect(generator).toHaveBeenCalledTimes(1);
    expect(audit).not.toBeNull();
    expect(audit!.mismatches[0]!.evidenceItemIds).toEqual(["ev-valid-1"]);
    expect(audit!.droppedCitationCount).toBe(1);
  });
});
