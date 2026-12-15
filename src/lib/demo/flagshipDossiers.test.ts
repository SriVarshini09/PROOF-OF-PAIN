import { describe, expect, it } from "vitest";
import { checkDomainPolicy } from "@/lib/compliance/domainGuard";
import { scrubPii } from "@/lib/compliance/piiScrubber";
import { verifyEvidenceGate } from "@/lib/compliance/quoteVerifier";
import { generateDossierPdf, loadDossierBySlug } from "@/lib/dossiers";
import { computeVerdict } from "@/lib/scoring/verdict";
import {
  FLAGSHIP_DOSSIER_SLUGS,
  getFlagshipDossierBySlug,
  getFlagshipDossierRawProofs,
  listFlagshipDossierSummaries,
} from "./flagshipDossiers";

describe("3 Pre-Generated Flagship Public Validation Dossiers", () => {
  const now = new Date("2026-12-14T12:00:00.000Z");

  it("lists all 3 flagship dossiers with Go verdicts and strong commercial proof", () => {
    const summaries = listFlagshipDossierSummaries(now);
    expect(summaries.map((s) => s.slug)).toEqual([
      "soc2-automation",
      "uptime-monitoring",
      "transactional-email",
    ]);

    for (const summary of summaries) {
      expect(summary.verdict).toBe("go");
      expect(summary.strongCount).toBeGreaterThanOrEqual(20);
      expect(summary.fundedCount).toBeGreaterThanOrEqual(10);
      expect(summary.topQuote.length).toBeGreaterThan(20);
    }
  });

  for (const slug of FLAGSHIP_DOSSIER_SLUGS) {
    it(`dossier "${slug}" passes verbatim quote lock, zero PII, non-social domain policy, exact computeVerdict math, and PDF export`, async () => {
      const dossier = getFlagshipDossierBySlug(slug, now);
      expect(dossier).not.toBeNull();
      const data = dossier!;

      const rawProofs = getFlagshipDossierRawProofs(slug, now);
      expect(rawProofs.length).toBe(data.evidence.length);

      for (const proof of rawProofs) {
        // 1. Verbatim quote & budget quote gate
        const gate = verifyEvidenceGate({
          excerptClean: proof.excerptClean,
          verifiedQuote: proof.verifiedQuote,
          budgetQuote: proof.budgetQuote,
          publishedAt: proof.publishedAt,
          isSelfPromo: false,
          now,
        });
        expect(gate.accepted, `Failed quote gate on ${proof.id}: ${gate.reasons.join(", ")}`).toBe(
          true
        );

        // 2. Zero PII
        const piiExcerpt = scrubPii(proof.excerptClean);
        expect(piiExcerpt.redactionsCount, `PII found in ${proof.id}`).toBe(0);

        // 3. Strictly non-social public venue
        const domainCheck = checkDomainPolicy(proof.canonicalUrl);
        expect(domainCheck.allowed, `Blocked domain in ${proof.id}: ${proof.canonicalUrl}`).toBe(
          true
        );
      }

      // 4. Exact computeVerdict match
      const recomputed = computeVerdict({
        evidence: rawProofs.map((p) => ({
          painScore: p.painScore,
          budgetTier: p.budgetTier,
          ageDays: p.ageDays,
        })),
        sourceHealth: {
          exa: "ok",
          hacker_news: "ok",
          github: "ok",
          stack_exchange: "ok",
        },
      });

      expect(data.scan.verdict).toBe(recomputed.verdict);
      expect(data.scan.strongCount).toBe(recomputed.strongCount);
      expect(data.scan.fundedCount).toBe(recomputed.fundedCount);
      expect(data.scan.isPartial).toBe(false);

      // 5. Seamless fallback via loadDossierBySlug(null, slug)
      const loaded = await loadDossierBySlug(null, slug);
      expect(loaded.status).toBe("ok");

      // 6. Valid PDF 1.4 export
      const pdfBytes = generateDossierPdf(data);
      const pdfHeader = Buffer.from(pdfBytes.slice(0, 8)).toString("utf8");
      expect(pdfHeader).toBe("%PDF-1.4");
      expect(pdfBytes.byteLength).toBeGreaterThan(1000);
      expect(data.isExample).toBe(true);
      const pdf = Buffer.from(pdfBytes).toString("latin1");
      expect(pdf.match(/OFFLINE EXAMPLE - NOT VERIFIED DEMAND/g)?.length).toBe(
        pdf.match(/\/Type \/Page /g)?.length
      );
      expect(pdf).not.toMatch(
        /Verified Timestamp|Funded Demand Verified|VERIFIED VERBATIM BUYER QUOTES/
      );
    });
  }
});
