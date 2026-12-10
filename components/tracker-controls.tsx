"use client";

import { useState, type FormEvent } from "react";
import type { NotFitReason, TrackerStatus } from "@/lib/db/types";
import { NOT_FIT_REASONS, TRACKER_STATUSES } from "@/lib/tracker/stats";

export interface TrackerControlsEntry {
  result_id: string;
  status: TrackerStatus;
  not_fit_reason: NotFitReason | null;
  note: string | null;
  updated_at: string;
}

export interface TrackerControlsProps {
  resultId: string;
  initialStatus?: TrackerStatus;
  initialNotFitReason?: NotFitReason | null;
  initialNote?: string | null;
  onChange?: (entry: TrackerControlsEntry) => void;
}

const ACTIVE_STATUS_STYLES: Record<TrackerStatus, string> = {
  new: "border-gray-900 bg-gray-900 text-white",
  sent: "border-blue-700 bg-blue-700 text-white",
  replied: "border-indigo-700 bg-indigo-700 text-white",
  call_booked: "border-amber-700 bg-amber-700 text-white",
  paid: "border-emerald-700 bg-emerald-700 text-white",
  not_fit: "border-red-700 bg-red-700 text-white",
};

export function TrackerControls({
  resultId,
  initialStatus = "new",
  initialNotFitReason = null,
  initialNote = null,
  onChange,
}: TrackerControlsProps) {
  const [status, setStatus] = useState<TrackerStatus>(initialStatus);
  const [notFitReason, setNotFitReason] = useState<NotFitReason | null>(
    initialStatus === "not_fit" ? initialNotFitReason : null
  );
  const [note, setNote] = useState<string>(initialNote ?? "");
  const [saving, setSaving] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function persist(next: {
    status: TrackerStatus;
    notFitReason: NotFitReason | null;
    note: string;
  }) {
    setSaving(true);
    setSavedFeedback(false);
    setError(null);

    const payloadNotFitReason =
      next.status === "not_fit" ? next.notFitReason : null;
    const trimmedNote = next.note.trim();

    try {
      const response = await fetch(`/api/tracker/${resultId}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          status: next.status,
          notFitReason: payloadNotFitReason,
          note: trimmedNote.length > 0 ? trimmedNote : null,
        }),
      });

      const data = (await response.json().catch(() => null)) as {
        entry?: TrackerControlsEntry;
        error?: string;
      } | null;

      if (!response.ok || !data?.entry) {
        setError(data?.error ?? "Could not save status. Try again.");
        setSaving(false);
        return;
      }

      setStatus(data.entry.status);
      setNotFitReason(data.entry.not_fit_reason);
      setNote(data.entry.note ?? "");
      setSavedFeedback(true);
      setSaving(false);
      onChange?.(data.entry);
    } catch {
      setError("Network error while saving. Try again.");
      setSaving(false);
    }
  }

  function handleStatusSelect(nextStatus: TrackerStatus) {
    const nextReason = nextStatus === "not_fit" ? notFitReason : null;
    setStatus(nextStatus);
    setNotFitReason(nextReason);
    void persist({
      status: nextStatus,
      notFitReason: nextReason,
      note,
    });
  }

  function handleReasonChange(value: string) {
    const nextReason = (value || null) as NotFitReason | null;
    setNotFitReason(nextReason);
    void persist({
      status,
      notFitReason: nextReason,
      note,
    });
  }

  function handleNoteSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void persist({
      status,
      notFitReason,
      note,
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Conversation status"
        >
          {TRACKER_STATUSES.map((option) => {
            const active = status === option.value;
            return (
              <button
                key={option.value}
                type="button"
                aria-pressed={active}
                disabled={saving}
                onClick={() => handleStatusSelect(option.value)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors disabled:opacity-60 ${
                  active
                    ? ACTIVE_STATUS_STYLES[option.value]
                    : "border-gray-200 bg-gray-50 text-gray-700 hover:border-gray-300 hover:bg-gray-100"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>

        <div className="text-xs" aria-live="polite">
          {saving ? (
            <span className="text-gray-500">Saving...</span>
          ) : savedFeedback ? (
            <span className="font-medium text-emerald-700">Saved</span>
          ) : null}
        </div>
      </div>

      {status === "not_fit" ? (
        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor={`not-fit-reason-${resultId}`}
            className="text-xs font-medium text-gray-700"
          >
            Why not a fit?
          </label>
          <select
            id={`not-fit-reason-${resultId}`}
            value={notFitReason ?? ""}
            disabled={saving}
            onChange={(event) => handleReasonChange(event.target.value)}
            className="rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs text-gray-800 focus:border-gray-900 focus:outline-none disabled:opacity-60"
          >
            <option value="">Select reason (optional)</option>
            {NOT_FIT_REASONS.map((reason) => (
              <option key={reason.value} value={reason.value}>
                {reason.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}

      <form
        onSubmit={handleNoteSubmit}
        className="flex flex-col gap-2 sm:flex-row sm:items-center"
      >
        <input
          type="text"
          value={note}
          onChange={(event) => {
            setNote(event.target.value);
            if (savedFeedback) {
              setSavedFeedback(false);
            }
          }}
          placeholder="Add a short note (optional)"
          maxLength={2000}
          aria-label="Conversation note"
          className="w-full flex-1 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-900 placeholder:text-gray-400 focus:border-gray-900 focus:outline-none"
        />
        <button
          type="submit"
          disabled={saving}
          className="shrink-0 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-800 hover:bg-gray-50 disabled:opacity-60"
        >
          Save note
        </button>
      </form>

      {error ? (
        <p className="text-xs text-red-600" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
