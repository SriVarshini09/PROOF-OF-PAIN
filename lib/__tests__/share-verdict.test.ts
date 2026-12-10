import { describe, expect, it } from "vitest";
import {
  buildAnonymizedVerdictReport,
  sanitizeAnonymizedQuote,
} from "@/lib/share-verdict";

describe("sanitizeAnonymizedQuote", () => {
  it("strips URLs, emails, and @handles from quotes", () => {
    const cleaned = sanitizeAnonymizedQuote(
      "Hey @marta_bakes check https://example.com/issue and mail test@shop.io please"
    );
    expect(cleaned).not.toContain("@marta_bakes");
    expect(cleaned).not.toContain("https://example.com");
    expect(cleaned).not.toContain("test@shop.io");
    expect(cleaned).toContain("[user]");
    expect(cleaned).toContain("[link]");
    expect(cleaned).toContain("[redacted]");
  });
});

describe("buildAnonymizedVerdictReport", () => {
  it("builds source breakdown, pain distribution, and caps anonymized quotes at 5", () => {
    const report = buildAnonymizedVerdictReport(
      {
        verdict: "go",
        strong_count: 22,
        created_at: "2026-12-10T10:00:00.000Z",
      },
      [
        { source: "hn", pain_score: 5, quote: "Lost orders @owner https://hn.com/1", posted_at: "2026-12-01T00:00:00.000Z" },
        { source: "github", pain_score: 4, quote: "Manual copy takes 4h", posted_at: "2026-12-02T00:00:00.000Z" },
        { source: "hn", pain_score: 3, quote: "Mild annoyance", posted_at: "2026-12-03T00:00:00.000Z" },
      ]
    );

    expect(report.verdict).toBe("go");
    expect(report.strongCount).toBe(22);
    expect(report.totalMatches).toBe(3);
    expect(report.sourceBreakdown.find((s) => s.source === "hn")?.count).toBe(2);
    expect(report.sourceBreakdown.find((s) => s.source === "github")?.count).toBe(1);
    expect(report.painDistribution.find((p) => p.score === 5)?.count).toBe(1);
    expect(report.sampleQuotes[0]?.quote).not.toContain("@owner");
    expect(report.sampleQuotes[0]?.quote).not.toContain("https://hn.com/1");
  });
});
