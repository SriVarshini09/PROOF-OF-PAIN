import { describe, expect, it } from "vitest";
import { normalizeForQuoteMatch, verifyEvidenceGate, verifyVerbatimQuote } from "./quoteVerifier";

describe("quoteVerifier", () => {
  const fixedNow = new Date("2026-12-13T00:00:00Z");

  it("normalizes smart quotes, dashes, and extra whitespace for verbatim matching", () => {
    const excerpt =
      "We’re currently paying $450/month for LegacyCI — and honestly, it’s still failing on every PR.";
    const quote =
      "We're currently paying $450/month for LegacyCI - and honestly, it's still failing";

    expect(normalizeForQuoteMatch(excerpt)).toContain(normalizeForQuoteMatch(quote));
    expect(verifyVerbatimQuote(excerpt, quote)).toBe(true);
  });

  it("rejects hallucinated or paraphrased quotes", () => {
    const excerpt = "Our GitHub Actions queue backs up every afternoon when 30 engineers merge.";
    const paraphrased = "GitHub Actions is super slow for our engineering team of 30 people.";

    expect(verifyVerbatimQuote(excerpt, paraphrased)).toBe(false);
  });

  it("enforces all evidence gates: self-promo, 90-day cutoff, verifiedQuote, and budgetQuote", () => {
    const excerpt =
      "We spend $900/mo on PagerDuty and are actively looking for an open-source alternative before renewal.";

    const valid = verifyEvidenceGate({
      excerptClean: excerpt,
      verifiedQuote: "actively looking for an open-source alternative before renewal",
      budgetQuote: "We spend $900/mo on PagerDuty",
      isSelfPromo: false,
      publishedAt: "2026-11-20T12:00:00Z",
      now: fixedNow,
    });
    expect(valid.accepted).toBe(true);
    expect(valid.reasons).toEqual([]);

    const selfPromo = verifyEvidenceGate({
      excerptClean: excerpt,
      verifiedQuote: "actively looking for an open-source alternative",
      isSelfPromo: true,
      publishedAt: "2026-11-20T12:00:00Z",
      now: fixedNow,
    });
    expect(selfPromo.accepted).toBe(false);
    expect(selfPromo.reasons).toContain("self_promotion");

    const stale = verifyEvidenceGate({
      excerptClean: excerpt,
      verifiedQuote: "actively looking for an open-source alternative",
      isSelfPromo: false,
      publishedAt: "2026-08-01T12:00:00Z",
      now: fixedNow,
    });
    expect(stale.accepted).toBe(false);
    expect(stale.reasons).toContain("older_than_90_days");

    const badBudgetQuote = verifyEvidenceGate({
      excerptClean: excerpt,
      verifiedQuote: "actively looking for an open-source alternative",
      budgetQuote: "We pay $5,000/month for Enterprise",
      isSelfPromo: false,
      publishedAt: "2026-12-01T12:00:00Z",
      now: fixedNow,
    });
    expect(badBudgetQuote.accepted).toBe(false);
    expect(badBudgetQuote.reasons).toContain("unverified_budget_quote");
  });
});
