"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Clock,
  ExternalLink,
  Loader2,
  MessageSquareText,
  PlayCircle,
  Quote,
  Save,
  Sparkles,
  Target,
  Trash2,
} from "lucide-react";
import { NextStepBar } from "@/components/NextStepBar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type {
  ConversationStatus,
  WeeklyGoalProgress,
  WhatWorkedSummary,
} from "@/lib/tracker/conversations";

interface EnrichedConversation {
  id: string;
  workspaceId: string;
  evidenceItemId: string;
  status: ConversationStatus;
  notFitReason: string | null;
  notes: string | null;
  lastContactedAt: string | null;
  followUpDueAt: string | null;
  problemStatement: string | null;
  evidence: {
    id: string;
    scanId: string;
    source: string;
    canonicalUrl: string;
    authorHandle: string | null;
    authorPublicLink: string | null;
    publishedAt: string;
    verifiedQuote: string;
    painScore: number;
    budgetTier: string;
    budgetQuote: string | null;
    intentType: string;
    leadRank: number;
  };
}

const PIPELINE_STAGES: ReadonlyArray<{ value: ConversationStatus; label: string }> = [
  { value: "new", label: "New" },
  { value: "sent", label: "Sent" },
  { value: "replied", label: "Replied" },
  { value: "call_booked", label: "Call booked" },
  { value: "paid", label: "Paid" },
  { value: "not_a_fit", label: "Not a fit" },
];

function getFollowUpBadge(item: EnrichedConversation): { text: string; urgent: boolean } | null {
  if (item.status !== "sent" || !item.followUpDueAt) return null;
  const diffMs = new Date(item.followUpDueAt).getTime() - Date.now();
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  if (diffDays <= 0) {
    return { text: "4-day follow-up due now", urgent: true };
  }
  return {
    text: `Follow-up due in ${diffDays}d`,
    urgent: diffDays <= 1,
  };
}

export default function ConversationTrackerPage() {
  const router = useRouter();
  const [items, setItems] = useState<EnrichedConversation[]>([]);
  const [weeklyProgress, setWeeklyProgress] = useState<WeeklyGoalProgress>({
    weeklyGoal: 10,
    completedThisWeek: 0,
    percentComplete: 0,
    overdueFollowUps: 0,
    dueSoonFollowUps: 0,
  });
  const [whatWorked, setWhatWorked] = useState<WhatWorkedSummary | null>(null);
  const [stageFilter, setStageFilter] = useState<ConversationStatus | "all">("all");
  const [notesDraft, setNotesDraft] = useState<Record<string, string>>({});
  const [notFitDraft, setNotFitDraft] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadTracker = useCallback(async () => {
    try {
      const [convRes, workedRes] = await Promise.all([
        fetch("/api/conversations", { cache: "no-store" }),
        fetch("/api/conversations/what-worked", { cache: "no-store" }),
      ]);
      if (!convRes.ok) {
        throw new Error(`Failed to load conversations (HTTP ${convRes.status})`);
      }
      const convData = (await convRes.json()) as {
        conversations: EnrichedConversation[];
        weeklyProgress: WeeklyGoalProgress;
      };
      setItems(convData.conversations ?? []);
      setWeeklyProgress(convData.weeklyProgress);
      if (workedRes.ok) {
        setWhatWorked((await workedRes.json()) as WhatWorkedSummary);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load tracker");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      if (active) {
        await loadTracker();
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [loadTracker]);

  const stageCounts = useMemo(() => {
    const counts: Record<string, number> = { all: items.length };
    for (const s of PIPELINE_STAGES) counts[s.value] = 0;
    for (const item of items) {
      counts[item.status] = (counts[item.status] ?? 0) + 1;
    }
    return counts;
  }, [items]);

  const visibleItems = useMemo(() => {
    if (stageFilter === "all") return items;
    return items.filter((item) => item.status === stageFilter);
  }, [items, stageFilter]);

  const handlePatch = async (
    id: string,
    patch: { status?: ConversationStatus; notes?: string | null; notFitReason?: string | null }
  ) => {
    setSavingId(id);
    try {
      const res = await fetch(`/api/conversations/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        throw new Error("Failed to update conversation");
      }
      await loadTracker();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Update failed");
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setSavingId(id);
    try {
      const res = await fetch(`/api/conversations/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        await loadTracker();
      }
    } finally {
      setSavingId(null);
    }
  };

  const handleSearchWhatWorked = () => {
    if (!whatWorked || whatWorked.totalWinningConversations === 0) return;
    const params = new URLSearchParams({
      from: "what-worked",
      prefill: whatWorked.suggestedDescription,
      phrases: whatWorked.topSearchPhrases.join(", "),
    });
    router.push(`/app/new?${params.toString()}`);
  };

  if (isLoading) {
    return (
      <div className="text-muted-foreground flex items-center justify-center gap-2 py-24 text-sm">
        <Loader2 className="size-4 animate-spin" />
        Loading Conversation Tracker…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <Badge variant="secondary">Closed-Loop Outreach Pipeline</Badge>
          <h1 className="text-3xl font-bold tracking-tight">Conversation Tracker</h1>
          <p className="text-muted-foreground text-sm">
            Track public replies and warm notes from New → Sent → Paid with automatic 4-day
            follow-up nudges.
          </p>
        </div>
        <Button
          type="button"
          onClick={handleSearchWhatWorked}
          disabled={!whatWorked || whatWorked.totalWinningConversations === 0}
          title={
            whatWorked && whatWorked.totalWinningConversations > 0
              ? "Pre-fill a new scan with winning problem statements & buyer phrases"
              : "Mark at least one conversation as Replied, Call booked, or Paid to unlock"
          }
        >
          <Sparkles className="size-4" />
          Search again with what worked
          {whatWorked && whatWorked.totalWinningConversations > 0
            ? ` (${whatWorked.totalWinningConversations})`
            : ""}
        </Button>
      </div>

      {error ? (
        <div
          role="status"
          className={
            error.includes("HTTP 500")
              ? "rounded-lg border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs text-sky-950"
              : "rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800"
          }
        >
          {error.includes("HTTP 500")
            ? "Conversation storage is offline in preview mode. Run a demand scan or inspect sample Two-Mode outreach drafts in the interactive demo."
            : error}
        </div>
      ) : null}

      {/* Weekly 10-Conversation Goal Progress Bar */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Target className="size-4" />
              Weekly Goal: {weeklyProgress.completedThisWeek} / {weeklyProgress.weeklyGoal}{" "}
              conversations
            </CardTitle>
            <div className="flex items-center gap-2">
              {weeklyProgress.overdueFollowUps > 0 ? (
                <Badge variant="destructive" className="gap-1">
                  <Clock className="size-3" />
                  {weeklyProgress.overdueFollowUps} overdue follow-up
                  {weeklyProgress.overdueFollowUps === 1 ? "" : "s"}
                </Badge>
              ) : null}
              <Badge variant="outline">{weeklyProgress.percentComplete}%</Badge>
            </div>
          </div>
          <CardDescription>
            Consistent outreach to 10 verified buyers per week compounds reply-calibrated demand
            discovery.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="bg-secondary h-2.5 w-full overflow-hidden rounded-full">
            <div
              className="bg-primary h-full rounded-full transition-all"
              style={{ width: `${weeklyProgress.percentComplete}%` }}
            />
          </div>
        </CardContent>
      </Card>

      {/* Status Pipeline Filter Bar */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setStageFilter("all")}
          className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
            stageFilter === "all"
              ? "bg-primary text-primary-foreground"
              : "bg-secondary hover:bg-secondary/80 text-secondary-foreground"
          }`}
        >
          All ({stageCounts.all ?? 0})
        </button>
        {PIPELINE_STAGES.map((stage) => (
          <button
            key={stage.value}
            type="button"
            onClick={() => setStageFilter(stage.value)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
              stageFilter === stage.value
                ? "bg-primary text-primary-foreground"
                : "bg-secondary hover:bg-secondary/80 text-secondary-foreground"
            }`}
          >
            {stage.label} ({stageCounts[stage.value] ?? 0})
          </button>
        ))}
      </div>

      {/* Conversation Cards */}
      {visibleItems.length === 0 ? (
        <Card>
          <CardContent className="mx-auto max-w-md space-y-4 py-12 text-center">
            <div className="bg-secondary mx-auto flex size-11 items-center justify-center rounded-full">
              <MessageSquareText className="text-muted-foreground size-5" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-semibold">
                No tracked conversations in this stage yet
              </h2>
              <p className="text-muted-foreground text-xs leading-relaxed">
                Click &ldquo;Track Conversation&rdquo; on any verified proof card in a scan to save
                public replies, get 4-day follow-up nudges, and calibrate future scans on what earns
                replies.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button asChild size="sm">
                <Link href="/app/new">Start a Demand Scan</Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href="/demo">
                  <PlayCircle className="size-3.5" />
                  See Sample Drafts in Demo
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {visibleItems.map((item) => {
            const followUp = getFollowUpBadge(item);
            const noteVal = notesDraft[item.id] ?? item.notes ?? "";
            const notFitVal = notFitDraft[item.id] ?? item.notFitReason ?? "";
            const isBusy = savingId === item.id;

            return (
              <Card key={item.id}>
                <CardContent className="space-y-3 pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge>Rank {item.evidence.leadRank}</Badge>
                      <Badge variant="secondary">Pain {item.evidence.painScore}/5</Badge>
                      <Badge variant="outline" className="capitalize">
                        {item.evidence.source.replace(/_/g, " ")}
                      </Badge>
                      {followUp ? (
                        <Badge
                          variant={followUp.urgent ? "destructive" : "outline"}
                          className="gap-1"
                        >
                          <Clock className="size-3" />
                          {followUp.text}
                        </Badge>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-2">
                      <select
                        value={item.status}
                        disabled={isBusy}
                        aria-label="Conversation status"
                        onChange={(e) =>
                          handlePatch(item.id, { status: e.target.value as ConversationStatus })
                        }
                        className="border-input bg-background rounded-md border px-2.5 py-1 text-xs font-medium"
                      >
                        {PIPELINE_STAGES.map((stage) => (
                          <option key={stage.value} value={stage.value}>
                            {stage.label}
                          </option>
                        ))}
                      </select>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        disabled={isBusy}
                        aria-label="Delete conversation"
                        onClick={() => handleDelete(item.id)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>

                  <blockquote className="bg-secondary/50 border-primary/40 flex gap-2.5 rounded-lg border-l-4 p-3 text-sm leading-relaxed">
                    <Quote className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                    <span>&ldquo;{item.evidence.verifiedQuote}&rdquo;</span>
                  </blockquote>

                  {item.problemStatement ? (
                    <p className="text-muted-foreground text-xs">
                      <span className="text-foreground font-medium">Problem statement: </span>
                      {item.problemStatement}
                    </p>
                  ) : null}

                  {item.status === "not_a_fit" ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={notFitVal}
                        onChange={(e) =>
                          setNotFitDraft((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        placeholder="Why was this not a fit? (e.g. wrong budget, already solved)"
                        className="border-input bg-background flex-1 rounded-md border px-2.5 py-1.5 text-xs"
                      />
                    </div>
                  ) : null}

                  <div className="flex flex-col gap-2 sm:flex-row">
                    <textarea
                      rows={2}
                      value={noteVal}
                      onChange={(e) =>
                        setNotesDraft((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      placeholder="Add outreach notes, reply highlights, or next steps…"
                      className="border-input bg-background flex-1 rounded-md border px-2.5 py-1.5 text-xs outline-none"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isBusy}
                      onClick={() =>
                        handlePatch(item.id, {
                          notes: noteVal || null,
                          ...(item.status === "not_a_fit"
                            ? { notFitReason: notFitVal || null }
                            : {}),
                        })
                      }
                    >
                      <Save className="size-3.5" />
                      Save Notes
                    </Button>
                  </div>

                  <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-3">
                      {item.evidence.authorHandle ? (
                        <span>@{item.evidence.authorHandle}</span>
                      ) : null}
                      <Link
                        href={`/app/search/${item.evidence.scanId}`}
                        className="hover:text-foreground underline underline-offset-4"
                      >
                        Open parent scan
                      </Link>
                    </div>
                    <a
                      href={item.evidence.canonicalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-foreground inline-flex items-center gap-1 font-medium hover:underline"
                    >
                      View source thread
                      <ExternalLink className="size-3.5" />
                    </a>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <NextStepBar
        title="Automate fresh 7-day buyer leads with Weekly Pain Radar"
        description="Get weekly email or Slack alerts when new high-budget buyers mention your pain or abandon a competitor."
        primaryAction={{ label: "Configure Radar", href: "/app/radar" }}
        secondaryAction={{ label: "Back to Dashboard", href: "/app" }}
      />
    </div>
  );
}
