import { describe, expect, it } from "vitest";
import { assertAllowedSourceUrl } from "@/lib/compliance/domainGuard";
import { scrubPii } from "@/lib/compliance/piiScrubber";
import { verifyVerbatimQuote } from "@/lib/compliance/quoteVerifier";
import { buildDemoScanFixture } from "./sampleScan";

describe("/demo deterministic offline sample scan integrity", () => {
  it("satisfies verbatim quote lock, non-social domain guard, zero PII, and valid citations", () => {
    const fixture = buildDemoScanFixture();

    expect(fixture.scan.status).toBe("completed");
    expect(fixture.scan.verdict).toBe("go");
    expect(fixture.scan.strongCount).toBeGreaterThanOrEqual(20);
    expect(fixture.scan.fundedCount).toBeGreaterThanOrEqual(5);

    const evidenceIds = new Set(fixture.evidence.map((e) => e.id));

    for (const item of fixture.evidence) {
      // Every URL must pass non-social domain guard
      expect(() => assertAllowedSourceUrl(item.canonicalUrl, "ingestion")).not.toThrow();

      // Every verified quote and budget quote must pass verbatim substring check
      expect(verifyVerbatimQuote(item.excerptClean, item.verifiedQuote)).toBe(true);
      if (item.budgetQuote) {
        expect(verifyVerbatimQuote(item.excerptClean, item.budgetQuote)).toBe(true);
      }

      // Zero private PII leaks
      const pii = scrubPii(item.excerptClean);
      expect(pii.redactionsCount).toBe(0);
    }

    // All Homepage Audit citations must reference valid sample evidence IDs
    for (const m of fixture.homepageAudit.mismatchesJson) {
      expect(m.evidenceItemIds.length).toBeGreaterThan(0);
      for (const id of m.evidenceItemIds) {
        expect(evidenceIds.has(id)).toBe(true);
      }
    }
    for (const h of fixture.homepageAudit.heroRewritesJson) {
      expect(h.evidenceItemIds.length).toBeGreaterThan(0);
      for (const id of h.evidenceItemIds) {
        expect(evidenceIds.has(id)).toBe(true);
      }
    }
    for (const o of fixture.homepageAudit.objectionsJson) {
      expect(o.evidenceItemIds.length).toBeGreaterThan(0);
      for (const id of o.evidenceItemIds) {
        expect(evidenceIds.has(id)).toBe(true);
      }
    }
  });
});
