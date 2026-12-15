"use client";

import { useMemo, useState } from "react";
import {
  ExternalLink,
  GitPullRequestClosed,
  Quote,
  DollarSign,
  MessageSquarePlus,
} from "lucide-react";
import type { Competitor, Conversation, OutreachDraft } from "@/db/schema";
import type { StreamedEvidenceItem } from "@/hooks/useScanStream";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { OutreachDraftPanel } from "./OutreachDraftPanel";

interface CompetitorGraveyardTabProps {
  isExample?: boolean;
  competitors: Competitor[];
  evidence: StreamedEvidenceItem[];
  outreachDrafts: Record<string, OutreachDraft[]>;
  conversations: Record<string, Conversation>;
  defaultTone?: string;
  onDraftsUpdated: (evidenceId: string, drafts: OutreachDraft[]) => void;
  onTrackConversation: (evidenceId: string) => Promise<void>;
}

function matchesCompetitor(item: StreamedEvidenceItem, comp: Competitor): boolean {
  const haystack = `${item.canonicalUrl} ${item.excerptClean} ${item.verifiedQuote}`.toLowerCase();
  if (comp.githubRepo) {
    const repoClean = comp.githubRepo
      .replace(/^https?:\/\/(?:www\.)?github\.com\//i, "")
      .replace(/\.git$/i, "")
      .replace(/\/$/, "")
      .toLowerCase();
    if (repoClean && haystack.includes(repoClean)) {
      return true;
    }
  }
  if (comp.name && haystack.includes(comp.name.toLowerCase())) {
    return true;
  }
  return false;
}

export function isGraveyardOrSwitchingItem(
  item: StreamedEvidenceItem,
  competitors: Competitor[]
): boolean {
  if (item.intentType === "seeking_alternative") {
    return true;
  }
  if (item.source === "github") {
    const lower = `${item.excerptClean} ${item.verifiedQuote}`.toLowerCase();
    if (
      /\b(?:wontfix|won't fix|enterprise[- ]only|abandoned|stale|no maintainer|unmaintained)\b/i.test(
        lower
      )
    ) {
      return true;
    }
    if (competitors.some((c) => matchesCompetitor(item, c))) {
      return true;
    }
  }
  return false;
}

export function CompetitorGraveyardTab({
  isExample = false,
  competitors,
  evidence,
  outreachDrafts,
  conversations,
  defaultTone,
  onDraftsUpdated,
  onTrackConversation,
}: CompetitorGraveyardTabProps) {
  const [selectedFilter, setSelectedFilter] = useState<string>("all");
  const [openDraftId, setOpenDraftId] = useState<string | null>(null);
  const [trackingId, setTrackingId] = useState<string | null>(null);

  const graveyardItems = useMemo(() => {
    return evidence.filter((item) => isGraveyardOrSwitchingItem(item, competitors));
  }, [evidence, competitors]);

  const visibleItems = useMemo(() => {
    if (selectedFilter === "all") return graveyardItems;
    if (selectedFilter === "switching") {
      return graveyardItems.filter((item) => item.intentType === "seeking_alternative");
    }
    const comp = competitors.find((c) => c.id === selectedFilter);
    if (!comp) return graveyardItems;
    return graveyardItems.filter((item) => matchesCompetitor(item, comp));
  }, [graveyardItems, selectedFilter, competitors]);

  const handleTrack = async (evidenceId: string) => {
    setTrackingId(evidenceId);
    try {
      await onTrackConversation(evidenceId);
    } finally {
      setTrackingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <GitPullRequestClosed className="size-4" />
            Competitor Graveyard &amp; Switching Radar ({graveyardItems.length})
          </CardTitle>
          <CardDescription>
            High-engagement unresolved/wontfix/enterprise-only competitor GitHub issues and active
            switching threads.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedFilter("all")}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
              selectedFilter === "all"
                ? "bg-primary text-primary-foreground"
                : "bg-secondary hover:bg-secondary/80 text-secondary-foreground"
            }`}
          >
            All ({graveyardItems.length})
          </button>
          <button
            type="button"
            onClick={() => setSelectedFilter("switching")}
            className={`rounded-full px-3 py-1 text-xs font-medium transition ${
              selectedFilter === "switching"
                ? "bg-primary text-primary-foreground"
                : "bg-secondary hover:bg-secondary/80 text-secondary-foreground"
            }`}
          >
            Seeking Alternative
          </button>
          {competitors.map((comp) => (
            <button
              key={comp.id}
              type="button"
              onClick={() => setSelectedFilter(comp.id)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                selectedFilter === comp.id
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary hover:bg-secondary/80 text-secondary-foreground"
              }`}
            >
              {comp.name}
              {comp.githubRepo ? ` (${comp.githubRepo})` : ""}
            </button>
          ))}
        </CardContent>
      </Card>

      {visibleItems.length === 0 ? (
        <Card>
          <CardContent className="text-muted-foreground py-12 text-center text-sm">
            No competitor graveyard issues or switching threads match this filter yet.
          </CardContent>
        </Card>
      ) : (
        visibleItems.map((item) => {
          const tracked = conversations[item.id];
          const itemDrafts = outreachDrafts[item.id] ?? [];
          const isOpen = openDraftId === item.id;
          return (
            <Card key={item.id}>
              <CardContent className="space-y-3 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge>Rank {item.leadRank}</Badge>
                    <Badge variant="secondary">Pain {item.painScore}/5</Badge>
                    <Badge variant="outline" className="capitalize">
                      {item.source.replace(/_/g, " ")}
                    </Badge>
                    <Badge variant="outline" className="capitalize">
                      {item.intentType.replace(/_/g, " ")}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setOpenDraftId(isOpen ? null : item.id)}
                    >
                      {isOpen ? "Hide Drafts" : `Drafts (${itemDrafts.length})`}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={tracked ? "secondary" : "default"}
                      disabled={Boolean(tracked) || trackingId === item.id}
                      onClick={() => handleTrack(item.id)}
                    >
                      <MessageSquarePlus className="size-3.5" />
                      {tracked
                        ? `Tracked (${tracked.status.replace(/_/g, " ")})`
                        : "Track Conversation"}
                    </Button>
                  </div>
                </div>

                <blockquote className="bg-secondary/50 border-primary/40 flex gap-2.5 rounded-lg border-l-4 p-3.5 text-sm leading-relaxed">
                  <Quote className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                  <span>&ldquo;{item.verifiedQuote}&rdquo;</span>
                </blockquote>

                {item.budgetQuote ? (
                  <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs text-emerald-950">
                    <DollarSign className="mt-0.5 size-3.5 shrink-0" />
                    <span>&ldquo;{item.budgetQuote}&rdquo;</span>
                  </div>
                ) : null}

                {isOpen ? (
                  <OutreachDraftPanel
                    evidenceId={item.id}
                    authorPublicLink={item.authorPublicLink}
                    drafts={itemDrafts}
                    defaultTone={defaultTone}
                    onDraftsUpdated={onDraftsUpdated}
                  />
                ) : null}

                <div className="flex items-center justify-end text-xs">
                  {isExample ? (
                    <Badge variant="outline">Sample quote</Badge>
                  ) : (
                    <a
                      href={item.canonicalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-foreground inline-flex items-center gap-1 font-medium hover:underline"
                    >
                      View source thread
                      <ExternalLink className="size-3.5" />
                    </a>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })
      )}
    </div>
  );
}
