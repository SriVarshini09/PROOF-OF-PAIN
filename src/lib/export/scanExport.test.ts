import { describe, expect, it } from "vitest";
import { formatScanAsCsv, formatScanAsMarkdown, type ScanExportPayload } from "./scanExport";

const SAMPLE_PAYLOAD: ScanExportPayload = {
  scanId: "11111111-1111-4111-8111-111111111111",
  productName: "LogPulse",
  productUrl: "https://logpulse.dev",
  verdict: "go",
  isPartial: false,
  strongCount: 24,
  fundedCount: 9,
  completedAt: "2026-12-13T10:00:00Z",
  sourceHealth: {
    exa: { source: "exa", status: "ok", fetchedCount: 30, latencyMs: 420 },
    hacker_news: { source: "hacker_news", status: "ok", fetchedCount: 18, latencyMs: 210 },
  },
  evidence: [
    {
      id: "ev-1",
      source: "hacker_news",
      canonicalUrl: "https://news.ycombinator.com/item?id=5001",
      authorHandle: "sre_alice",
      authorPublicLink: "https://news.ycombinator.com/user?id=sre_alice",
      publishedAt: "2026-12-10T10:00:00Z",
      verifiedQuote: 'We pay $1,400/mo, and "alerts" still drop overnight.',
      painScore: 5,
      budgetTier: "active_spend",
      budgetQuote: "We pay $1,400/mo",
      intentType: "seeking_alternative",
      leadRank: 96,
    },
    {
      id: "ev-2",
      source: "github",
      canonicalUrl: "https://github.com/org/repo/issues/42",
      authorHandle: "dev_bob",
      authorPublicLink: null,
      publishedAt: "2026-12-09T08:00:00Z",
      verifiedQuote: "Really frustrated by missing dark mode in the CLI output.",
      painScore: 4,
      budgetTier: "none",
      budgetQuote: null,
      intentType: "venting",
      leadRank: 53,
    },
  ],
};

describe("scanExport", () => {
  it("exports valid RFC 4180 CSV with escaped quotes, commas, and quadrants", () => {
    const csv = formatScanAsCsv(SAMPLE_PAYLOAD);
    const lines = csv.split("\r\n");
    expect(lines[0]).toContain("lead_rank,quadrant,source,pain_score,budget_tier");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain("96,funded_pain,hacker_news,5,active_spend");
    expect(lines[1]).toContain('"We pay $1,400/mo, and ""alerts"" still drop overnight."');
    expect(lines[2]).toContain("53,hobby_trap,github,4,none");
  });

  it("exports structured Markdown report with verdict, 2x2 matrix, source health, and proof cards", () => {
    const md = formatScanAsMarkdown(SAMPLE_PAYLOAD);
    expect(md).toContain("# Proof of Pain — Validation Report: LogPulse");
    expect(md).toContain("**Verdict:** Go");
    expect(md).toContain("| Funded Pain (High Pain + Budget Proof) | 1 |");
    expect(md).toContain("| Hobby Trap (High Pain + No Budget) | 1 |");
    expect(md).toContain("| exa | ok | 30 | 420 |");
    expect(md).toContain('> "We pay $1,400/mo, and "alerts" still drop overnight."');
    expect(md).toContain('- **Budget Proof Quote:** "We pay $1,400/mo"');
    expect(md).toContain("https://news.ycombinator.com/item?id=5001");
  });
});
