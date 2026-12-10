"use client";

import { useState } from "react";

interface WeeklyAlertToggleProps {
  searchId: string;
  initialEnabled: boolean;
  lastCheckedAt: string | null;
  lastNewCount: number;
}

export function WeeklyAlertToggle({
  searchId,
  initialEnabled,
  lastCheckedAt,
  lastNewCount,
}: WeeklyAlertToggleProps) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleToggle() {
    const nextValue = !enabled;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/searches/${searchId}/alert`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: nextValue }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        weeklyAlertEnabled?: boolean;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Could not update weekly alert.");
        return;
      }
      setEnabled(Boolean(data.weeklyAlertEnabled));
    } catch {
      setError("Network error while saving weekly alert.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-gray-900">
              Weekly Pain Alert
            </h2>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                enabled
                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                  : "bg-gray-100 text-gray-600 border border-gray-200"
              }`}
            >
              {enabled ? "Active · Mondays" : "Off"}
            </span>
          </div>
          <p className="mt-1 text-sm text-gray-600">
            Re-checks public sources every Monday for new pain 4 to 5 posts from
            the last 7 days and adds them here automatically.
          </p>
          {lastCheckedAt ? (
            <p className="mt-1.5 text-xs text-gray-500">
              Last checked {lastCheckedAt.slice(0, 10)} · {lastNewCount} new{" "}
              {lastNewCount === 1 ? "strong match" : "strong matches"} found.
            </p>
          ) : null}
        </div>

        <button
          type="button"
          onClick={handleToggle}
          disabled={saving}
          className={`rounded-lg px-4 py-2 text-xs font-medium transition-colors disabled:opacity-60 ${
            enabled
              ? "border border-gray-300 bg-white text-gray-800 hover:bg-gray-50"
              : "bg-gray-900 text-white hover:bg-gray-800"
          }`}
        >
          {saving
            ? "Saving..."
            : enabled
            ? "Turn off weekly alert"
            : "Turn on weekly alert"}
        </button>
      </div>

      {error ? (
        <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </p>
      ) : null}
    </section>
  );
}
