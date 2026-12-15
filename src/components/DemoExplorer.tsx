"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  DollarSign,
  MessageSquarePlus,
  Quote,
  Sparkles,
} from "lucide-react";
import { BudgetProofMatrix } from "@/components/BudgetProofMatrix";
import { DemandDetectiveMascot, type MascotMood } from "@/components/DemandDetectiveMascot";
import {
  CompetitorGraveyardTab,
  isGraveyardOrSwitchingItem,
} from "@/components/CompetitorGraveyardTab";
import { HomepageAuditTab } from "@/components/HomepageAuditTab";
import { PainClustersSummary } from "@/components/PainClustersSummary";
import { SourceHealthBar } from "@/components/SourceHealthBar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { DemoScanFixture } from "@/lib/demo/sampleScan";
import {
  QUADRANT_META,
  classifyBudgetProofQuadrant,
  type BudgetProofQuadrant,
} from "@/lib/scoring/matrix";

type DemoTab = "proof" | "homepage_audit" | "graveyard";

const SOURCE_LABELS: Record<string, string> = {
  hacker_news: "Hacker News",
  github: "GitHub",
  stack_exchange: "Stack Exchange",
  exa: "Exa Search",
  fallback: "Public Web",
};

export function DemoExplorer({ fixture }: { fixture: DemoScanFixture }) {
  const [activeTab, setActiveTab] = useState<DemoTab>("proof");
  const [selectedQuadrant, setSelectedQuadrant] = useState<BudgetProofQuadrant | "all">("all");
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [openDraftId, setOpenDraftId] = useState<string | null>("demo-ev-01");

  const evidenceById = useMemo(
    () => new Map(fixture.evidence.map((item) => [item.id, item])),
    [fixture.evidence]
  );

  const graveyardCount = useMemo(
    () =>
      fixture.evidence.filter((item) => isGraveyardOrSwitchingItem(item, fixture.competitors))
        .length,
    [fixture.evidence, fixture.competitors]
  );

  const availableSources = useMemo(
    () => Array.from(new Set(fixture.evidence.map((item) => item.source))).sort(),
    [fixture.evidence]
  );

  const selectedClusterEvidenceIds = useMemo(() => {
    if (!selectedClusterId) return null;
    const cluster = fixture.painClusters.find((c) => c.id === selectedClusterId);
    return cluster ? new Set(cluster.evidenceIdsJson ?? []) : null;
  }, [selectedClusterId, fixture.painClusters]);

  const filteredEvidence = useMemo(() => {
    return fixture.evidence.filter((item) => {
      if (selectedClusterEvidenceIds && !selectedClusterEvidenceIds.has(item.id)) return false;
      if (selectedQuadrant !== "all") {
        const q = classifyBudgetProofQuadrant({
          painScore: item.painScore,
          budgetTier: item.budgetTier,
        });
        if (q !== selectedQuadrant) return false;
      }
      if (sourceFilter !== "all" && item.source !== sourceFilter) return false;
      return true;
    });
  }, [fixture.evidence, selectedClusterEvidenceIds, selectedQuadrant, sourceFilter]);

  const demoMascotMood: MascotMood =
    activeTab === "homepage_audit"
      ? "inspecting"
      : activeTab === "graveyard"
        ? "celebrating"
        : "searching";
  const demoMascotSpeech =
    activeTab === "homepage_audit"
      ? "Comparing homepage jargon against simulated buyer wording!"
      : activeTab === "graveyard"
        ? "Spotting abandoned competitor issues & switching triggers!"
        : "Click any quadrant or pain cluster below to filter the sample quotes.";

  return (
    <div className="animate-fade-up space-y-6">
      <div className="flex flex-col justify-between gap-4 rounded-2xl border border-indigo-200/90 bg-gradient-to-r from-indigo-50/90 via-violet-50/60 to-teal-50/80 px-5 py-4 text-sm text-indigo-950 shadow-xs lg:flex-row lg:items-center">
        <div className="space-y-1">
          <div className="flex items-center gap-2 font-semibold text-indigo-900">
            <Sparkles className="size-4 text-indigo-600" />
            Interactive Offline Demo · Zero Live API Calls
          </div>
          <p className="max-w-2xl text-xs leading-relaxed opacity-90">
            This example uses simulated quotes, source activity and budget signals. It does not show
            live or verified buyer demand.
          </p>
          <div className="pt-1.5">
            <Button asChild size="sm">
              <Link href="/app/new">
                Scan Your Own Product
                <ArrowRight className="size-4" />
              </Link>
            </Button>
          </div>
        </div>
        <DemandDetectiveMascot mood={demoMascotMood} size="sm" speech={demoMascotSpeech} />
      </div>

      <div className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">Interactive Sample Scan</Badge>
          <Badge variant="outline">Deterministic Verdict Engine</Badge>
        </div>
        <h1 className="text-3xl font-bold tracking-tight">{fixture.product.name}</h1>
        <p className="text-muted-foreground text-xs">{fixture.product.canonicalUrl}</p>
      </div>

      <div className="border-b" role="tablist" aria-label="Demo scan sections">
        <div className="flex flex-nowrap gap-1 overflow-x-auto overflow-y-hidden">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "proof"}
            onClick={() => setActiveTab("proof")}
            className={`shrink-0 border-b-2 px-3.5 py-2.5 text-xs font-medium whitespace-nowrap transition sm:px-4 sm:text-sm ${
              activeTab === "proof"
                ? "border-primary text-foreground"
                : "text-muted-foreground hover:text-foreground border-transparent"
            }`}
          >
            Proof &amp; Verdict ({fixture.evidence.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "homepage_audit"}
            onClick={() => setActiveTab("homepage_audit")}
            className={`shrink-0 border-b-2 px-3.5 py-2.5 text-xs font-medium whitespace-nowrap transition sm:px-4 sm:text-sm ${
              activeTab === "homepage_audit"
                ? "border-primary text-foreground"
                : "text-muted-foreground hover:text-foreground border-transparent"
            }`}
          >
            Homepage Copy Audit ({fixture.homepageAudit.mismatchesJson.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "graveyard"}
            onClick={() => setActiveTab("graveyard")}
            className={`shrink-0 border-b-2 px-3.5 py-2.5 text-xs font-medium whitespace-nowrap transition sm:px-4 sm:text-sm ${
              activeTab === "graveyard"
                ? "border-primary text-foreground"
                : "text-muted-foreground hover:text-foreground border-transparent"
            }`}
          >
            Competitor Graveyard &amp; Switching ({graveyardCount})
          </button>
        </div>
      </div>

      {activeTab === "homepage_audit" ? (
        <HomepageAuditTab
          isExample
          audit={fixture.homepageAudit}
          evidenceById={evidenceById}
          isRunning={false}
        />
      ) : activeTab === "graveyard" ? (
        <CompetitorGraveyardTab
          isExample
          competitors={fixture.competitors}
          evidence={fixture.evidence}
          outreachDrafts={fixture.outreachDrafts}
          conversations={{}}
          defaultTone="technical_peer"
          onDraftsUpdated={() => {}}
          onTrackConversation={async () => {}}
        />
      ) : (
        <div className="space-y-6">
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-5 text-emerald-950">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="size-5" />
                  <span className="text-xl font-bold">Example verdict: Go</span>
                </div>
                <p className="text-sm opacity-90">
                  This sample meets the Go threshold: at least 20 strong matches, including 5 with
                  active spend or costly workarounds.
                </p>
              </div>
              <div className="flex items-center gap-6 text-sm">
                <div>
                  <div className="text-xs opacity-75">Strong (Pain ≥ 4)</div>
                  <div className="text-2xl font-bold tabular-nums">{fixture.scan.strongCount}</div>
                </div>
                <div>
                  <div className="text-xs opacity-75">Budget Proof</div>
                  <div className="text-2xl font-bold tabular-nums">{fixture.scan.fundedCount}</div>
                </div>
              </div>
            </div>
          </div>

          <SourceHealthBar
            isExample
            sourceHealth={fixture.scan.sourceHealthJson}
            isRunning={false}
          />

          <BudgetProofMatrix
            isExample
            matrix={fixture.matrix}
            selectedQuadrant={selectedQuadrant}
            onSelectQuadrant={setSelectedQuadrant}
          />

          <PainClustersSummary
            clusters={fixture.painClusters}
            selectedClusterId={selectedClusterId}
            onSelectCluster={setSelectedClusterId}
          />

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-muted-foreground text-xs font-medium">Filter by source:</span>
            <button
              type="button"
              onClick={() => setSourceFilter("all")}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                sourceFilter === "all"
                  ? "bg-primary text-primary-foreground"
                  : "bg-secondary text-secondary-foreground"
              }`}
            >
              All ({fixture.evidence.length})
            </button>
            {availableSources.map((src) => (
              <button
                key={src}
                type="button"
                onClick={() => setSourceFilter(src)}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  sourceFilter === src
                    ? "bg-primary text-primary-foreground"
                    : "bg-secondary text-secondary-foreground"
                }`}
              >
                {SOURCE_LABELS[src] ?? src.replace(/_/g, " ")}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {filteredEvidence.map((item) => {
              const quadrant = classifyBudgetProofQuadrant({
                painScore: item.painScore,
                budgetTier: item.budgetTier,
              });
              const drafts = fixture.outreachDrafts[item.id] ?? [];
              const isOpen = openDraftId === item.id;

              return (
                <Card key={item.id}>
                  <CardContent className="space-y-3 pt-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="secondary">Rank {item.leadRank}</Badge>
                        <Badge variant="outline">Pain {item.painScore}/5</Badge>
                        <Badge variant="outline">{QUADRANT_META[quadrant].label}</Badge>
                        <Badge variant="outline">
                          {SOURCE_LABELS[item.source] ?? item.source.replace(/_/g, " ")}
                        </Badge>
                      </div>
                      <Badge variant="outline">Sample quote</Badge>
                    </div>

                    <blockquote className="border-primary/40 flex gap-2 border-l-2 pl-3 text-sm leading-relaxed">
                      <Quote className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                      <span>&ldquo;{item.verifiedQuote}&rdquo;</span>
                    </blockquote>

                    {item.budgetQuote ? (
                      <div className="flex items-start gap-1.5 rounded-md bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                        <DollarSign className="mt-0.5 size-3.5 shrink-0" />
                        <span>
                          <strong>Budget proof ({item.budgetTier}):</strong> &ldquo;
                          {item.budgetQuote}&rdquo;
                        </span>
                      </div>
                    ) : null}

                    {drafts.length > 0 ? (
                      <div className="pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setOpenDraftId(isOpen ? null : item.id)}
                        >
                          <MessageSquarePlus className="size-4" />
                          {isOpen
                            ? "Hide Two-Mode Drafts"
                            : `View Two-Mode Drafts (${drafts.length})`}
                        </Button>

                        {isOpen ? (
                          <div className="mt-3 grid gap-3 md:grid-cols-2">
                            {drafts.map((draft) => (
                              <div
                                key={draft.id}
                                className="bg-secondary/40 rounded-lg border p-3.5 text-xs"
                              >
                                <div className="mb-1.5 flex items-center justify-between">
                                  <Badge variant="secondary">
                                    {draft.mode === "public_reply"
                                      ? "Public Helpful Reply (Zero Pitch)"
                                      : "Warm Direct Note (Public Bio Link)"}
                                  </Badge>
                                  <span className="text-muted-foreground">
                                    {draft.wordCount} words
                                  </span>
                                </div>
                                {draft.threadContextSummary ? (
                                  <p className="text-muted-foreground mb-2 text-[11px] italic">
                                    Thread context: {draft.threadContextSummary}
                                  </p>
                                ) : null}
                                <p className="leading-relaxed">{draft.body}</p>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ) : null}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
