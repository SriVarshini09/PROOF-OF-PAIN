"use client";

import { useState } from "react";
import type { VoiceOfCustomerCopy } from "@/lib/ai/copy-builder";
import {
  formatResultsAsCsv,
  formatResultsAsMarkdown,
  type ExportableResult,
} from "@/lib/export";

interface VocCopyAndExportProps {
  searchId: string;
  verdictLine: string;
  strongCount: number;
  exportRows: ExportableResult[];
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function VocCopyAndExport({
  searchId,
  verdictLine,
  strongCount,
  exportRows,
}: VocCopyAndExportProps) {
  const [copy, setCopy] = useState<VoiceOfCustomerCopy | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleGenerateCopy() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/searches/${searchId}/copy`, {
        method: "POST",
      });
      const data = (await res.json().catch(() => ({}))) as {
        copy?: VoiceOfCustomerCopy;
        error?: string;
      };
      if (!res.ok || !data.copy) {
        setError(data.error ?? "Could not build copy. Try again.");
        return;
      }
      setCopy(data.copy);
    } catch {
      setError("Network error while generating copy.");
    } finally {
      setLoading(false);
    }
  }

  function handleCopyAll() {
    if (!copy) return;
    const text = [
      "Headlines:",
      ...copy.headlines.map((h) => `- ${h}`),
      "",
      "Pain-removal bullets:",
      ...copy.bullets.map((b) => `- ${b}`),
      "",
      "Objections & answers:",
      ...copy.objections.map((o) => `- ${o.objection} -> ${o.answer}`),
    ].join("\n");
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-gray-900">
            Voice-of-Customer copy &amp; export
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            Turn your verified quotes into landing-page copy, or export all
            unlocked proof cards, drafts, and notes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              triggerDownload(
                `proof-of-pain-${searchId.slice(0, 8)}.csv`,
                formatResultsAsCsv(exportRows),
                "text/csv;charset=utf-8;"
              )
            }
            className="rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-xs font-medium text-gray-800 hover:bg-gray-50"
          >
            Download CSV
          </button>
          <button
            type="button"
            onClick={() =>
              triggerDownload(
                `proof-of-pain-${searchId.slice(0, 8)}.md`,
                formatResultsAsMarkdown({ verdictLine, strongCount }, exportRows),
                "text/markdown;charset=utf-8;"
              )
            }
            className="rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-xs font-medium text-gray-800 hover:bg-gray-50"
          >
            Download Markdown
          </button>
          <button
            type="button"
            onClick={handleGenerateCopy}
            disabled={loading}
            className="rounded-lg bg-gray-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-gray-800 disabled:opacity-60"
          >
            {loading
              ? "Building copy..."
              : copy
              ? "Rebuild copy"
              : "Build landing page copy"}
          </button>
        </div>
      </div>

      {error ? (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}

      {copy ? (
        <div className="space-y-4 border-t border-gray-100 pt-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-gray-500">
              Drafted from your verified quotes
            </span>
            <button
              type="button"
              onClick={handleCopyAll}
              className="rounded-md border border-gray-300 px-2.5 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50"
            >
              {copied ? "Copied" : "Copy all"}
            </button>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-gray-900">
              Headline ideas
            </h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-gray-700">
              {copy.headlines.map((h, i) => (
                <li key={i}>{h}</li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-gray-900">
              Pain-removal bullets
            </h3>
            <ul className="mt-1.5 list-disc space-y-1 pl-5 text-sm text-gray-700">
              {copy.bullets.map((b, i) => (
                <li key={i}>{b}</li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-semibold text-gray-900">
              Objections &amp; plain answers
            </h3>
            <div className="mt-1.5 space-y-2">
              {copy.objections.map((o, i) => (
                <div
                  key={i}
                  className="rounded-lg border border-gray-100 bg-gray-50 p-3 text-sm"
                >
                  <p className="font-medium text-gray-900">{o.objection}</p>
                  <p className="mt-0.5 text-gray-700">{o.answer}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
