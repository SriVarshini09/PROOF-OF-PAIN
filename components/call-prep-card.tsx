"use client";

import { useState } from "react";
import type { CallPrepCard as CallPrepData } from "@/lib/ai/call-prep";

interface CallPrepCardProps {
  resultId: string;
}

export function CallPrepCard({ resultId }: CallPrepCardProps) {
  const [prep, setPrep] = useState<CallPrepData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleGenerate() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/results/${resultId}/call-prep`, {
        method: "POST",
      });
      const data = (await res.json().catch(() => ({}))) as {
        callPrep?: CallPrepData;
        error?: string;
      };
      if (!res.ok || !data.callPrep) {
        setError(data.error ?? "Could not build call prep. Try again.");
        return;
      }
      setPrep(data.callPrep);
    } catch {
      setError("Network error while building call prep.");
    } finally {
      setLoading(false);
    }
  }

  function handleCopy() {
    if (!prep) return;
    const text = [
      `Opener: ${prep.opener}`,
      "",
      "Discovery questions:",
      ...prep.questions.map((q, i) => `${i + 1}. ${q}`),
      "",
      "Signals to listen for:",
      ...prep.listenFor.map((s) => `- ${s}`),
    ].join("\n");
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-900">
            Discovery Call Prep
          </p>
          <p className="text-xs text-indigo-800/80">
            Get 5 non-leading questions grounded in what this person publicly said.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {prep ? (
            <button
              type="button"
              onClick={handleCopy}
              className="rounded-md border border-indigo-300 bg-white px-2.5 py-1 text-xs font-medium text-indigo-900 hover:bg-indigo-50"
            >
              {copied ? "Copied" : "Copy notes"}
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleGenerate}
            disabled={loading}
            className="rounded-md bg-indigo-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-800 disabled:opacity-60"
          >
            {loading
              ? "Preparing..."
              : prep
              ? "Refresh questions"
              : "Prepare discovery call"}
          </button>
        </div>
      </div>

      {error ? <p className="text-xs text-red-700">{error}</p> : null}

      {prep ? (
        <div className="space-y-3 border-t border-indigo-200/70 pt-3 text-sm text-gray-800">
          <div>
            <p className="text-xs font-semibold text-gray-900">Warm opener</p>
            <p className="mt-0.5 text-gray-700">{prep.opener}</p>
          </div>
          <div>
            <p className="text-xs font-semibold text-gray-900">
              5 discovery questions
            </p>
            <ol className="mt-1 list-decimal space-y-1 pl-5 text-gray-700">
              {prep.questions.map((q, i) => (
                <li key={i}>{q}</li>
              ))}
            </ol>
          </div>
          <div>
            <p className="text-xs font-semibold text-gray-900">
              Buying signals to listen for
            </p>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-gray-700">
              {prep.listenFor.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </div>
  );
}
