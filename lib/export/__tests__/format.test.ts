import { describe, expect, it } from "vitest";
import {
  formatResultsAsCsv,
  formatResultsAsMarkdown,
  sanitizeCsvCell,
  type ExportableProofRow,
} from "@/lib/export/format";

const BASE_ROW: ExportableProofRow = {
  source: "hn",
  authorName: "pat_founder",
  authorProfileUrl: "https://news.ycombinator.com/user?id=pat_founder",
  companyName: "Acme Labs",
  postedAt: "2026-08-14T15:30:00Z",
  painScore: 5,
  quote: "We waste hours every week chasing broken CSV exports.",
  reason: "Directly describes recurring export pain in team workflows.",
  url: "https://news.ycombinator.com/item?id=123456",
};

describe("sanitizeCsvCell", () => {
  it("returns empty string for null and undefined", () => {
    expect(sanitizeCsvCell(null)).toBe("");
    expect(sanitizeCsvCell(undefined)).toBe("");
  });

  it("leaves plain text and positive numbers unquoted", () => {
    expect(sanitizeCsvCell("plain text")).toBe("plain text");
    expect(sanitizeCsvCell(42)).toBe("42");
  });

  it("wraps cells containing commas, double quotes, or newlines and escapes quotes", () => {
    expect(sanitizeCsvCell("a, b")).toBe('"a, b"');
    expect(sanitizeCsvCell('He said "ouch"')).toBe('"He said ""ouch"""');
    expect(sanitizeCsvCell("line 1\nline 2")).toBe('"line 1\nline 2"');
    expect(sanitizeCsvCell("line 1\r\nline 2")).toBe('"line 1\r\nline 2"');
  });

  it("neutralizes spreadsheet formula injection prefixes", () => {
    expect(sanitizeCsvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(sanitizeCsvCell("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    expect(sanitizeCsvCell("-1")).toBe("'-1");
    expect(sanitizeCsvCell(-1)).toBe("'-1");
    expect(sanitizeCsvCell("@evil")).toBe("'@evil");
    expect(sanitizeCsvCell("\t=1+1")).toBe("'\t=1+1");
    expect(sanitizeCsvCell("\r=1+1")).toBe('"' + "'\r=1+1" + '"');
  });

  it("neutralizes formulas and still quotes when commas or quotes are present", () => {
    expect(sanitizeCsvCell('=HYPERLINK("https://evil.test","click")')).toBe(
      `"'=HYPERLINK(""https://evil.test"",""click"")"`
    );
  });
});

describe("formatResultsAsCsv", () => {
  it("outputs headers only for empty rows and never includes email or phone columns", () => {
    const csv = formatResultsAsCsv([]);
    expect(csv).toBe(
      "Source,Author,Author Profile URL,Company,Posted At,Pain Score,Quote,Reason,URL,Draft Message,Tracker Status,Not Fit Reason,Tracker Note"
    );
    expect(csv.toLowerCase()).not.toContain("email");
    expect(csv.toLowerCase()).not.toContain("phone");
  });

  it("formats rows as RFC-4180 CSV with CRLF line endings and sanitized cells", () => {
    const rows: ExportableProofRow[] = [
      {
        ...BASE_ROW,
        quote: '=SUM(A1:A2), "broken"\nnext line',
        draftMessage: "Hey Pat, saw your HN note.",
        trackerStatus: "sent",
        notFitReason: null,
        trackerNote: "Followed up on Thursday",
      },
      {
        source: "github",
        authorName: null,
        authorProfileUrl: null,
        companyName: null,
        postedAt: null,
        painScore: null,
        quote: null,
        reason: null,
        url: "https://github.com/org/repo/issues/99",
      },
    ];

    const csv = formatResultsAsCsv(rows);
    const lines = csv.split("\r\n");

    expect(lines.length).toBe(3);
    expect(lines[0]).toContain("Source,Author");
    expect(lines[1]).toBe(
      [
        "Hacker News",
        "pat_founder",
        "https://news.ycombinator.com/user?id=pat_founder",
        "Acme Labs",
        "2026-08-14T15:30:00Z",
        "5",
        `"'=SUM(A1:A2), ""broken""\nnext line"`,
        "Directly describes recurring export pain in team workflows.",
        "https://news.ycombinator.com/item?id=123456",
        '"Hey Pat, saw your HN note."',
        "sent",
        "",
        "Followed up on Thursday",
      ].join(",")
    );
    expect(lines[2]).toBe(
      "GitHub,,,,,,,,https://github.com/org/repo/issues/99,,,,"
    );
  });
});

describe("formatResultsAsMarkdown", () => {
  it("handles empty rows with and without metadata", () => {
    const plain = formatResultsAsMarkdown([]);
    expect(plain).toContain("# Proof of Pain Export");
    expect(plain).toContain("No results to export.");
    expect(plain).not.toContain("**Verdict:**");

    const withMeta = formatResultsAsMarkdown([], {
      title: "Billing Pain Search",
      verdictLine: "Rethink: only 2 people with strong proof.",
    });
    expect(withMeta).toContain("# Billing Pain Search");
    expect(withMeta).toContain(
      "**Verdict:** Rethink: only 2 people with strong proof."
    );
    expect(withMeta).toContain("No results to export.");
  });

  it("formats rows without optional draft or tracker fields", () => {
    const md = formatResultsAsMarkdown([BASE_ROW]);

    expect(md).toContain("# Proof of Pain Export");
    expect(md).toContain("_1 result_");
    expect(md).toContain("## 1. pat_founder (Acme Labs) — Hacker News");
    expect(md).toContain("- **Pain Score:** 5/5");
    expect(md).toContain("- **Posted:** Aug 14, 2026");
    expect(md).toContain(
      "- **Author Profile:** [pat_founder](https://news.ycombinator.com/user?id=pat_founder)"
    );
    expect(md).toContain(
      "- **Source URL:** https://news.ycombinator.com/item?id=123456"
    );
    expect(md).toContain(
      "> We waste hours every week chasing broken CSV exports."
    );
    expect(md).toContain(
      "**Why it matches:** Directly describes recurring export pain in team workflows."
    );
    expect(md).not.toContain("### Outreach Tracker");
    expect(md).not.toContain("### Draft Message");
  });

  it("includes metadata, multi-line quotes, drafts, and tracker fields when present", () => {
    const md = formatResultsAsMarkdown(
      [
        {
          ...BASE_ROW,
          source: "stackexchange",
          authorName: null,
          authorProfileUrl: null,
          companyName: null,
          quote: "Line one\nLine two",
          draftMessage: "Hi there,\nSaw your post about exports.",
          trackerStatus: "not_fit",
          notFitReason: "too_old",
          trackerNote: "Already switched vendors.",
        },
      ],
      {
        title: "Q4 Export Research",
        verdictLine: "Go: 24 people with strong proof.",
      }
    );

    expect(md).toContain("# Q4 Export Research");
    expect(md).toContain("**Verdict:** Go: 24 people with strong proof.");
    expect(md).toContain("## 1. Unknown author — Stack Exchange");
    expect(md).toContain("> Line one\n> Line two");
    expect(md).toContain("### Outreach Tracker");
    expect(md).toContain("- **Status:** not fit");
    expect(md).toContain("- **Not Fit Reason:** too old");
    expect(md).toContain("- **Note:** Already switched vendors.");
    expect(md).toContain("### Draft Message");
    expect(md).toContain("> Hi there,\n> Saw your post about exports.");
  });
});
