"use client";

import { Activity, AlertTriangle, CheckCircle2, MinusCircle, XCircle } from "lucide-react";
import type { SourceHealthEntry } from "@/db/schema";
import { Badge } from "@/components/ui/badge";

interface SourceHealthBarProps {
  isExample?: boolean;
  sourceHealth: Record<string, SourceHealthEntry>;
  isRunning: boolean;
}

const SOURCE_LABELS: Record<string, string> = {
  exa: "Exa Search",
  fallback: "Tavily Fallback",
  hacker_news: "Hacker News",
  github: "GitHub GraphQL",
  stack_exchange: "Stack Exchange",
};

const EXPECTED_SOURCES = ["exa", "hacker_news", "github", "stack_exchange"] as const;

export function SourceHealthBar({
  sourceHealth,
  isRunning,
  isExample = false,
}: SourceHealthBarProps) {
  const keys = Array.from(new Set([...EXPECTED_SOURCES, ...Object.keys(sourceHealth)]));

  return (
    <div className="bg-card rounded-xl border p-4 shadow-xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Activity className="size-4 shrink-0" />
          <span>{isExample ? "Simulated Source Health" : "Public Non-Social Source Health"}</span>
        </div>
        {isRunning ? (
          <Badge variant="secondary">Scanning live…</Badge>
        ) : (
          <span className="text-muted-foreground text-xs">
            Social &amp; mirror domains hard-blocked
          </span>
        )}
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {keys.map((key) => {
          const entry = sourceHealth[key];
          const label = SOURCE_LABELS[key] ?? key;

          if (!entry) {
            return (
              <div
                key={key}
                className="bg-secondary/40 flex flex-col justify-between gap-1 rounded-lg border px-3 py-2 text-xs"
              >
                <span className="font-medium">{label}</span>
                <span className="text-muted-foreground">{isRunning ? "Fetching…" : "Pending"}</span>
              </div>
            );
          }

          const Icon =
            entry.status === "ok"
              ? CheckCircle2
              : entry.status === "degraded"
                ? AlertTriangle
                : entry.status === "failed"
                  ? XCircle
                  : MinusCircle;

          const toneClass =
            entry.status === "ok"
              ? "text-emerald-700"
              : entry.status === "degraded"
                ? "text-amber-700"
                : entry.status === "failed"
                  ? "text-red-700"
                  : "text-muted-foreground";

          return (
            <div
              key={key}
              className="flex flex-col justify-between gap-1.5 rounded-lg border px-3 py-2.5 text-xs"
              title={entry.error ?? undefined}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  <Icon className={`size-3.5 shrink-0 ${toneClass}`} />
                  <span className="font-medium whitespace-nowrap">{label}</span>
                </div>
                <span className={`shrink-0 font-semibold capitalize ${toneClass}`}>
                  {entry.status}
                </span>
              </div>
              <div className="text-muted-foreground flex items-center justify-between text-[11px] tabular-nums">
                <span>{entry.fetchedCount} fetched</span>
                {typeof entry.latencyMs === "number" ? <span>{entry.latencyMs}ms</span> : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
