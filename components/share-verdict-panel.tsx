"use client";

import Link from "next/link";
import { useState } from "react";

interface ShareVerdictPanelProps {
  searchId: string;
  initialShareToken: string | null;
}

export function ShareVerdictPanel({
  searchId,
  initialShareToken,
}: ShareVerdictPanelProps) {
  const [token, setToken] = useState<string | null>(initialShareToken);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreate() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/searches/${searchId}/share`, {
        method: "POST",
      });
      const data = (await res.json().catch(() => ({}))) as {
        shareToken?: string;
        error?: string;
      };
      if (!res.ok || !data.shareToken) {
        setError(data.error ?? "Could not create share link.");
        return;
      }
      setToken(data.shareToken);
    } catch {
      setError("Network error while creating share link.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRevoke() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/searches/${searchId}/share`, {
        method: "DELETE",
      });
      if (!res.ok) {
        setError("Could not revoke share link.");
        return;
      }
      setToken(null);
    } catch {
      setError("Network error while revoking share link.");
    } finally {
      setBusy(false);
    }
  }

  function handleCopy() {
    if (!token) return;
    const url =
      typeof window !== "undefined"
        ? `${window.location.origin}/share/${token}`
        : `/share/${token}`;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(url);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-gray-900">
            Share anonymized verdict
          </h2>
          <p className="mt-1 text-sm text-gray-600">
            Share a clean read-only verdict card with co-founders or investors.
            Author handles, profiles, and original URLs are never shown.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {token ? (
            <>
              <Link
                href={`/share/${token}`}
                target="_blank"
                className="rounded-lg border border-gray-300 bg-white px-3.5 py-2 text-xs font-medium text-gray-800 hover:bg-gray-50"
              >
                Open card ↗
              </Link>
              <button
                type="button"
                onClick={handleCopy}
                className="rounded-lg bg-gray-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-gray-800"
              >
                {copied ? "Copied link" : "Copy link"}
              </button>
              <button
                type="button"
                onClick={handleRevoke}
                disabled={busy}
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-60"
              >
                Revoke
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={handleCreate}
              disabled={busy}
              className="rounded-lg bg-gray-900 px-4 py-2 text-xs font-medium text-white hover:bg-gray-800 disabled:opacity-60"
            >
              {busy ? "Creating..." : "Create share link"}
            </button>
          )}
        </div>
      </div>

      {error ? (
        <p className="mt-3 text-xs text-red-700">{error}</p>
      ) : null}
    </section>
  );
}
