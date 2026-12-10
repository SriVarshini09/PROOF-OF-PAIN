"use client";

import {
  formatResultsAsCsv,
  formatResultsAsMarkdown,
  type ExportableProofRow,
  type ExportMarkdownMeta,
} from "@/lib/export/format";

export interface ExportButtonsProps {
  rows: ExportableProofRow[];
  filenamePrefix?: string;
  meta?: ExportMarkdownMeta;
  disabled?: boolean;
}

function sanitizeFilenamePrefix(prefix?: string): string {
  const cleaned = (prefix ?? "proof-of-pain")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || "proof-of-pain";
}

function triggerBlobDownload(
  content: string,
  filename: string,
  mimeType: string
): void {
  const blob = new Blob([content], { type: mimeType });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    document.body.removeChild(link);
    URL.revokeObjectURL(objectUrl);
  }
}

export function ExportButtons({
  rows,
  filenamePrefix,
  meta,
  disabled = false,
}: ExportButtonsProps) {
  const isDisabled = disabled || rows.length === 0;
  const safePrefix = sanitizeFilenamePrefix(filenamePrefix);

  function handleExportCsv() {
    if (isDisabled) {
      return;
    }
    const csv = formatResultsAsCsv(rows);
    triggerBlobDownload(csv, `${safePrefix}.csv`, "text/csv;charset=utf-8");
  }

  function handleExportMarkdown() {
    if (isDisabled) {
      return;
    }
    const markdown = formatResultsAsMarkdown(rows, meta);
    triggerBlobDownload(
      markdown,
      `${safePrefix}.md`,
      "text/markdown;charset=utf-8"
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        onClick={handleExportCsv}
        disabled={isDisabled}
        className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-800 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Export CSV
      </button>

      <button
        type="button"
        onClick={handleExportMarkdown}
        disabled={isDisabled}
        className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-800 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
      >
        Export Markdown
      </button>
    </div>
  );
}
