import type { Source } from "@/lib/fetchers/types";
import { formatShortDate, SOURCE_LABELS } from "@/lib/search-results";

export interface ExportableProofRow {
  source: Source;
  authorName: string | null;
  authorProfileUrl: string | null;
  companyName: string | null;
  postedAt: string | null;
  painScore: number | null;
  quote: string | null;
  reason: string | null;
  url: string;
  draftMessage?: string | null;
  trackerStatus?: string | null;
  notFitReason?: string | null;
  trackerNote?: string | null;
}

export interface ExportMarkdownMeta {
  title?: string;
  verdictLine?: string;
}

const FORMULA_TRIGGER_PATTERN = /^[=+\-@\t\r]/;
const CSV_NEEDS_QUOTING_PATTERN = /[",\n\r]/;

const CSV_HEADERS = [
  "Source",
  "Author",
  "Author Profile URL",
  "Company",
  "Posted At",
  "Pain Score",
  "Quote",
  "Reason",
  "URL",
  "Draft Message",
  "Tracker Status",
  "Not Fit Reason",
  "Tracker Note",
] as const;

export function sanitizeCsvCell(
  value: string | number | null | undefined
): string {
  if (value === null || value === undefined) {
    return "";
  }

  let cell = String(value);

  if (FORMULA_TRIGGER_PATTERN.test(cell)) {
    cell = `'${cell}`;
  }

  if (CSV_NEEDS_QUOTING_PATTERN.test(cell)) {
    return `"${cell.replace(/"/g, '""')}"`;
  }

  return cell;
}

export function formatResultsAsCsv(
  rows: ReadonlyArray<ExportableProofRow>
): string {
  const headerLine = CSV_HEADERS.map((header) => sanitizeCsvCell(header)).join(
    ","
  );

  if (rows.length === 0) {
    return headerLine;
  }

  const dataLines = rows.map((row) =>
    [
      SOURCE_LABELS[row.source] ?? row.source,
      row.authorName,
      row.authorProfileUrl,
      row.companyName,
      row.postedAt,
      row.painScore,
      row.quote,
      row.reason,
      row.url,
      row.draftMessage,
      row.trackerStatus,
      row.notFitReason,
      row.trackerNote,
    ]
      .map((cell) => sanitizeCsvCell(cell))
      .join(",")
  );

  return [headerLine, ...dataLines].join("\r\n");
}

function toBlockquote(text: string): string {
  return text
    .trim()
    .split(/\r?\n/)
    .map((line) => (line.length > 0 ? `> ${line}` : ">"))
    .join("\n");
}

function formatTrackerStatusLabel(status: string): string {
  return status.replace(/_/g, " ");
}

export function formatResultsAsMarkdown(
  rows: ReadonlyArray<ExportableProofRow>,
  meta?: ExportMarkdownMeta
): string {
  const title = meta?.title?.trim() || "Proof of Pain Export";
  const verdictLine = meta?.verdictLine?.trim() || null;

  const sections: string[] = [`# ${title}`];

  if (verdictLine) {
    sections.push(`**Verdict:** ${verdictLine}`);
  }

  if (rows.length === 0) {
    sections.push("No results to export.");
    return sections.join("\n\n");
  }

  sections.push(
    `_${rows.length} ${rows.length === 1 ? "result" : "results"}_`
  );

  rows.forEach((row, index) => {
    const sourceLabel = SOURCE_LABELS[row.source] ?? row.source;
    const authorLabel = row.authorName?.trim() || "Unknown author";
    const companyLabel = row.companyName?.trim() || null;
    const formattedDate = formatShortDate(row.postedAt) ?? row.postedAt?.trim() ?? null;

    const headingParts = [`## ${index + 1}. ${authorLabel}`];
    if (companyLabel) {
      headingParts.push(`(${companyLabel})`);
    }
    headingParts.push(`— ${sourceLabel}`);

    const entryLines: string[] = [headingParts.join(" ")];

    const detailBullets: string[] = [];
    if (typeof row.painScore === "number") {
      detailBullets.push(`- **Pain Score:** ${row.painScore}/5`);
    }
    if (formattedDate) {
      detailBullets.push(`- **Posted:** ${formattedDate}`);
    }
    if (row.authorProfileUrl?.trim()) {
      detailBullets.push(
        `- **Author Profile:** [${authorLabel}](${row.authorProfileUrl.trim()})`
      );
    }
    detailBullets.push(`- **Source URL:** ${row.url.trim()}`);

    entryLines.push(detailBullets.join("\n"));

    if (row.quote?.trim()) {
      entryLines.push(toBlockquote(row.quote));
    }

    if (row.reason?.trim()) {
      entryLines.push(`**Why it matches:** ${row.reason.trim()}`);
    }

    const trackerLines: string[] = [];
    if (row.trackerStatus?.trim()) {
      trackerLines.push(
        `- **Status:** ${formatTrackerStatusLabel(row.trackerStatus.trim())}`
      );
    }
    if (row.notFitReason?.trim()) {
      trackerLines.push(
        `- **Not Fit Reason:** ${formatTrackerStatusLabel(row.notFitReason.trim())}`
      );
    }
    if (row.trackerNote?.trim()) {
      trackerLines.push(`- **Note:** ${row.trackerNote.trim()}`);
    }
    if (trackerLines.length > 0) {
      entryLines.push(`### Outreach Tracker\n\n${trackerLines.join("\n")}`);
    }

    if (row.draftMessage?.trim()) {
      entryLines.push(`### Draft Message\n\n${toBlockquote(row.draftMessage)}`);
    }

    sections.push(entryLines.join("\n\n"));
  });

  return sections.join("\n\n---\n\n");
}
