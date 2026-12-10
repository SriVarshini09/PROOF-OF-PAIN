"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import type { SearchStatus } from "@/lib/db/types";

const POLL_INTERVAL_MS = 3000;

interface SearchStatusResponse {
  id: string;
  status: SearchStatus;
  verdict: string | null;
  strong_count: number;
  unlocked: boolean;
}

export function SearchRunningPoller({ searchId }: { searchId: string }) {
  const router = useRouter();
  const [pollError, setPollError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function checkStatus() {
      try {
        const response = await fetch(`/api/searches/${searchId}`, {
          cache: "no-store",
        });
        if (!response.ok) {
          if (active) {
            setPollError("Still checking status...");
          }
          return;
        }
        const data = (await response.json()) as SearchStatusResponse;
        if (!active) {
          return;
        }
        setPollError(null);
        if (data.status === "done" || data.status === "failed") {
          router.refresh();
        }
      } catch {
        if (active) {
          setPollError("Connection hiccup. Retrying...");
        }
      }
    }

    const intervalId = setInterval(() => {
      void checkStatus();
    }, POLL_INTERVAL_MS);

    return () => {
      active = false;
      clearInterval(intervalId);
    };
  }, [router, searchId]);

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-6 space-y-3">
      <div className="flex items-center gap-3">
        <span
          className="inline-block h-3 w-3 animate-pulse rounded-full bg-gray-900"
          aria-hidden="true"
        />
        <h2 className="text-base font-semibold text-gray-900">
          Checking public posts...
        </h2>
      </div>
      <p className="text-sm text-gray-600">
        We are searching Hacker News, GitHub issues, Stack Exchange, and public
        web posts from the past year, then scoring each match. This page updates
        automatically when your verdict is ready.
      </p>
      {pollError ? (
        <p className="text-xs text-gray-500">{pollError}</p>
      ) : null}
    </div>
  );
}
