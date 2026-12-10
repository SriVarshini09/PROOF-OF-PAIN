"use client";

import { useState } from "react";

interface FounderVoicePanelProps {
  searchId: string;
  initialVoiceSample: string | null;
  onDraftsUpdated: (drafts: Record<string, string>) => void;
}

export function FounderVoicePanel({
  searchId,
  initialVoiceSample,
  onDraftsUpdated,
}: FounderVoicePanelProps) {
  const [open, setOpen] = useState(Boolean(initialVoiceSample));
  const [voiceSample, setVoiceSample] = useState(initialVoiceSample ?? "");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleCalibrate() {
    setSaving(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await fetch(`/api/searches/${searchId}/drafts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ voiceSample: voiceSample.trim() || null }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        drafts?: Array<{ resultId: string; message: string }>;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Could not regenerate drafts. Try again.");
        return;
      }
      if (Array.isArray(data.drafts)) {
        const mapped: Record<string, string> = {};
        for (const item of data.drafts) {
          mapped[item.resultId] = item.message;
        }
        onDraftsUpdated(mapped);
      }
      setFeedback("Drafts updated to match your voice.");
    } catch {
      setError("Network error while updating drafts.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-gray-900">
            Founder Voice Calibration
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            Paste 1 or 2 short messages you wrote so your outreach drafts sound
            like you.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-xs font-medium text-gray-800 hover:bg-gray-50"
        >
          {open ? "Hide" : "Calibrate voice"}
        </button>
      </div>

      {open ? (
        <div className="mt-4 space-y-3 border-t border-gray-100 pt-4">
          <textarea
            rows={4}
            maxLength={800}
            value={voiceSample}
            onChange={(e) => setVoiceSample(e.target.value)}
            placeholder="Example: Hey Alex — saw your comment about CI flakes eating your afternoon. I built a small tool that spots flaky tests before merge. Open to a 10-min chat this week?"
            disabled={saving}
            className="block w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-gray-900 focus:outline-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-gray-500">
              {voiceSample.length}/800 characters · drafts stay under 80 words
            </span>
            <button
              type="button"
              onClick={handleCalibrate}
              disabled={saving}
              className="rounded-lg bg-gray-900 px-4 py-2 text-xs font-medium text-white hover:bg-gray-800 disabled:opacity-60"
            >
              {saving ? "Updating drafts..." : "Save voice & regenerate drafts"}
            </button>
          </div>
          {feedback ? <p className="text-xs text-emerald-700">{feedback}</p> : null}
          {error ? <p className="text-xs text-red-700">{error}</p> : null}
        </div>
      ) : null}
    </section>
  );
}
