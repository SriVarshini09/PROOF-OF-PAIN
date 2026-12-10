import type { TrackerStatus } from "@/lib/db/types";
import type { Source } from "@/lib/fetchers/types";
import { SOURCE_LABELS } from "@/lib/search-results";

export interface ExportableResult {
  source: Source;
  painScore: number | null;
  postedAt: string | null;
  authorName: string | null;
  authorProfileUrl: string | null;
  url: string;
  quote: string | null;
  reason: string | null;
  status: TrackerStatus;
  note: string | null;
  draft: string | null;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  let str = String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatResultsAsCsv(rows: ExportableResult[]): string {
  const headers = [
    "source",
    "pain_score",
    "posted_at",
    "author_name",
    "author_profile_url",
    "url",
    "quote",
    "reason",
    "status",
    "note",
    "draft",
  ];

  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.source,
        row.painScore,
        row.postedAt,
        row.authorName,
        row.authorProfileUrl,
        row.url,
        row.quote,
        row.reason,
        row.status,
        row.note,
        row.draft,
      ]
        .map(escapeCsvCell)
        .join(",")
    );
  }

  return lines.join("\n");
}

export function formatResultsAsMarkdown(
  meta: { verdictLine: string; strongCount: number },
  rows: ExportableResult[]
): string {
  const lines: string[] = [
    "# Proof of Pain — Search Report",
    "",
    `**Verdict:** ${meta.verdictLine}`,
    `**Strong results:** ${meta.strongCount}`,
    `**Exported cards:** ${rows.length}`,
    "",
    "---",
    "",
  ];

  if (rows.length === 0) {
    lines.push("_No matching proof cards in this export._");
    return lines.join("\n");
  }

  rows.forEach((row, idx) => {
    const sourceLabel = SOURCE_LABELS[row.source] ?? row.source;
    const author = row.authorName ? `@${row.authorName}` : "Unknown author";
    const datePart = row.postedAt ? row.postedAt.slice(0, 10) : "Unknown date";
    const painPart = row.painScore !== null ? `Pain ${row.painScore}/5` : "Unscored";

    lines.push(`## ${idx + 1}. ${sourceLabel} · ${painPart} · ${author} (${datePart})`);
    lines.push("");
    if (row.quote) {
      lines.push(`> "${row.quote.replace(/\n+/g, " ")}"`);
      lines.push("");
    }
    if (row.reason) {
      lines.push(`- **Why it matches:** ${row.reason}`);
    }
    lines.push(`- **Original:** ${row.url}`);
    if (row.authorProfileUrl) {
      lines.push(`- **Profile:** ${row.authorProfileUrl}`);
    }
    lines.push(`- **Status:** ${row.status}`);
    if (row.note) {
      lines.push(`- **Note:** ${row.note}`);
    }
    if (row.draft) {
      lines.push(`- **Draft message:** ${row.draft.replace(/\n+/g, " ")}`);
    }
    lines.push("");
  });

  return lines.join("\n");
}
