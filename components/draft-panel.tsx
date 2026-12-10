"use client";

import { useEffect, useRef, useState } from "react";
import { countWords, MAX_DRAFT_WORDS } from "@/lib/draft-words";

export interface DraftPanelProps {
  resultId: string;
  initialMessage: string;
}

export function DraftPanel({ resultId, initialMessage }: DraftPanelProps) {
  const [message, setMessage] = useState(initialMessage);
  const [savedMessage, setSavedMessage] = useState(initialMessage);
  const [saving, setSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saved" | "error">(
    "idle"
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const wordCount = countWords(message);
  const isOverLimit = wordCount > MAX_DRAFT_WORDS;
  const trimmedMessage = message.trim();
  const isDirty = message !== savedMessage;

  async function handleSave() {
    if (saving || trimmedMessage.length === 0) {
      return;
    }

    setSaving(true);
    setSaveStatus("idle");
    setErrorMessage(null);

    try {
      const response = await fetch(`/api/drafts/${encodeURIComponent(resultId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: trimmedMessage }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        message?: string;
        error?: string;
      };

      if (!response.ok) {
        setSaveStatus("error");
        setErrorMessage(data.error ?? "Could not save draft. Try again.");
        return;
      }

      const persisted = data.message ?? trimmedMessage;
      setMessage(persisted);
      setSavedMessage(persisted);
      setSaveStatus("saved");
    } catch {
      setSaveStatus("error");
      setErrorMessage("Could not save draft. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleCopy() {
    if (trimmedMessage.length === 0) {
      return;
    }

    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => {
        setCopied(false);
      }, 2000);
    } catch {
      setErrorMessage("Could not copy to clipboard. Copy the text manually.");
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label
          htmlFor={`draft-${resultId}`}
          className="text-xs font-semibold uppercase tracking-wide text-gray-600"
        >
          Message draft
        </label>
        <span
          className={`text-xs font-medium ${
            isOverLimit ? "text-amber-700" : "text-gray-500"
          }`}
        >
          {wordCount} {wordCount === 1 ? "word" : "words"}
          {isOverLimit ? ` (aim for under ${MAX_DRAFT_WORDS})` : ""}
        </span>
      </div>

      <textarea
        id={`draft-${resultId}`}
        value={message}
        onChange={(event) => {
          setMessage(event.target.value);
          if (saveStatus !== "idle") {
            setSaveStatus("idle");
          }
          if (errorMessage) {
            setErrorMessage(null);
          }
        }}
        rows={4}
        maxLength={2000}
        className="w-full rounded-lg border border-gray-300 bg-gray-50/50 px-3 py-2 text-sm leading-relaxed text-gray-900 focus:border-gray-900 focus:bg-white focus:outline-none"
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || trimmedMessage.length === 0 || !isDirty}
            className="inline-flex items-center rounded-lg bg-gray-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save"}
          </button>

          <button
            type="button"
            onClick={handleCopy}
            disabled={trimmedMessage.length === 0}
            className="inline-flex items-center rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-medium text-gray-800 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {copied ? "Copied" : "Copy"}
          </button>

          {saveStatus === "saved" ? (
            <span className="text-xs font-medium text-emerald-700">Saved</span>
          ) : null}

          {saveStatus === "error" && errorMessage ? (
            <span className="text-xs font-medium text-red-700">
              {errorMessage}
            </span>
          ) : null}

          {saveStatus !== "error" && errorMessage ? (
            <span className="text-xs font-medium text-amber-700">
              {errorMessage}
            </span>
          ) : null}
        </div>
      </div>

      <p className="text-xs text-gray-500">
        Send this yourself, from your own account. Change it so it sounds like
        you.
      </p>
    </div>
  );
}
