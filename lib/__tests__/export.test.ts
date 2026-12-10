import { describe, expect, it } from "vitest";
import {
  formatResultsAsCsv,
  formatResultsAsMarkdown,
  type ExportableResult,
} from "@/lib/export";

const SAMPLE_ROW: ExportableResult = {
  source: "hn",
  painScore: 5,
  postedAt: "2026-11-15T12:00:00.000Z",
  authorName: "marta_bakes",
  authorProfileUrl: "https://news.ycombinator.com/user?id=marta_bakes",
  url: "https://news.ycombinator.com/item?id=12345",
  quote: 'We lost "three" orders, every week.',
  reason: "Direct revenue loss.",
  status: "sent",
  note: "=HYPERLINK(bad)",
  draft: "Hi Marta, saw your HN comment.",
};

describe("formatResultsAsCsv", () => {
  it("formats headers and escapes commas, quotes, and leading formula chars", () => {
    const csv = formatResultsAsCsv([SAMPLE_ROW]);
    const lines = csv.split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe(
      "source,pain_score,posted_at,author_name,author_profile_url,url,quote,reason,status,note,draft"
    );
    expect(lines[1]).toContain('"We lost ""three"" orders, every week."');
    expect(lines[1]).toContain("'=HYPERLINK(bad)");
  });

  it("returns only headers when rows are empty", () => {
    expect(formatResultsAsCsv([]).split("\n")).toHaveLength(1);
  });
});

describe("formatResultsAsMarkdown", () => {
  it("formats verdict summary and ranked proof cards", () => {
    const md = formatResultsAsMarkdown(
      { verdictLine: "Go: 34 people with strong proof. Start with these 10.", strongCount: 34 },
      [SAMPLE_ROW]
    );
    expect(md).toContain("# Proof of Pain — Search Report");
    expect(md).toContain("Go: 34 people with strong proof.");
    expect(md).toContain("@marta_bakes");
    expect(md).toContain("Pain 5/5");
    expect(md).toContain("Hi Marta, saw your HN comment.");
  });
});
