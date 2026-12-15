"use client";

import { use, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Download,
  ExternalLink,
  Filter,
  Loader2,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Quote,
  DollarSign,
  Lock,
  MessageSquarePlus,
  Sparkles,
} from "lucide-react";
import { BudgetProofMatrix } from "@/components/BudgetProofMatrix";
import {
  CompetitorGraveyardTab,
  isGraveyardOrSwitchingItem,
} from "@/components/CompetitorGraveyardTab";
import { HomepageAuditTab } from "@/components/HomepageAuditTab";
import { NextStepBar } from "@/components/NextStepBar";
import { OutreachDraftPanel } from "@/components/OutreachDraftPanel";
import { PainClustersSummary } from "@/components/PainClustersSummary";
import { ShareDossierPanel } from "@/components/ShareDossierPanel";
import { SourceHealthBar } from "@/components/SourceHealthBar";
import { applyPlanGatingToScan, getPlanEntitlements } from "@/lib/billing/plans";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { Conversation } from "@/db/schema";
import { useScanStream } from "@/hooks/useScanStream";
import {
  QUADRANT_META,
  classifyBudgetProofQuadrant,
  type BudgetProofQuadrant,
} from "@/lib/scoring/matrix";
import type { VerdictCode } from "@/lib/scoring/verdict";

type SearchTab = "proof" | "homepage_audit" | "graveyard";

const VERDICT_STYLES: Record<VerdictCode, { label: string; bannerClass: string; summary: string }> =
  {
    go: {
      label: "Go",
      bannerClass: "border-emerald-300 bg-emerald-50 text-emerald-950",
      summary: "Strong 90-day buyer demand with verifiable commercial budget proof.",
    },
    go_hobby_risk: {
      label: "Go (Hobby-Risk Warning)",
      bannerClass: "border-amber-300 bg-amber-50 text-amber-950",
      summary:
        "High complaint volume, but fewer than 5 strong matches show verifiable budget proof.",
    },
    maybe: {
      label: "Maybe",
      bannerClass: "border-sky-300 bg-sky-50 text-sky-950",
      summary:
        "Moderate signal (5–19 strong matches). Refine ICP or problem framing before committing.",
    },
    rethink: {
      label: "Rethink",
      bannerClass: "border-red-300 bg-red-50 text-red-950",
      summary:
        "Fewer than 5 strong matches across healthy public non-social venues in the last 90 days.",
    },
    partial_scan: {
      label: "Partial Scan",
      bannerClass: "border-amber-300 bg-amber-50 text-amber-950",
      summary:
        "One or more core sources were degraded or unavailable. Retry for free without a Rethink penalty.",
    },
  };

function formatRelativeDays(isoDate: string): string {
  const diffMs = Date.now() - new Date(isoDate).getTime();
  const days = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
  if (days === 0) return "Today";
  if (days === 1) return "1d ago";
  return `${days}d ago`;
}

export default function ScanResultsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id: scanId } = use(params);
  const router = useRouter();
  const { tab: initialTabParam } = use(searchParams);
  const {
    scan,
    product,
    competitors,
    evidence,
    painClusters,
    homepageAudit,
    outreachDrafts,
    conversations,
    dossier,
    workspacePlanTier,
    matrix,
    hiddenCopyAuditCount,
    isLoading,
    error,
    streamMode,
    refresh,
    setEvidenceDrafts,
    setEvidenceConversation,
    setDossier,
  } = useScanStream(scanId);

  const [activeTab, setActiveTab] = useState<SearchTab>(
    initialTabParam === "homepage_audit" || initialTabParam === "graveyard"
      ? initialTabParam
      : "proof"
  );
  const [selectedQuadrant, setSelectedQuadrant] = useState<BudgetProofQuadrant | "all">("all");
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<string>("all");
  const [budgetFilter, setBudgetFilter] = useState<string>("all");
  const [intentFilter, setIntentFilter] = useState<string>("all");
  const [minPain, setMinPain] = useState<number>(1);
  const [isRetrying, setIsRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [openDraftId, setOpenDraftId] = useState<string | null>(null);
  const [trackingId, setTrackingId] = useState<string | null>(null);

  const isRunning = scan?.status === "queued" || scan?.status === "running";

  const evidenceById = useMemo(() => {
    return new Map(evidence.map((item) => [item.id, item]));
  }, [evidence]);

  const graveyardCount = useMemo(() => {
    return evidence.filter((item) => isGraveyardOrSwitchingItem(item, competitors)).length;
  }, [evidence, competitors]);

  const availableSources = useMemo(() => {
    return Array.from(new Set(evidence.map((e) => e.source))).sort();
  }, [evidence]);

  const selectedClusterEvidenceIds = useMemo(() => {
    if (!selectedClusterId) return null;
    const cluster = painClusters.find((c) => c.id === selectedClusterId);
    return cluster ? new Set(cluster.evidenceIdsJson ?? []) : null;
  }, [selectedClusterId, painClusters]);

  const filteredEvidence = useMemo(() => {
    return evidence.filter((item) => {
      if (selectedClusterEvidenceIds && !selectedClusterEvidenceIds.has(item.id)) {
        return false;
      }
      if (selectedQuadrant !== "all") {
        const q = classifyBudgetProofQuadrant({
          painScore: item.painScore,
          budgetTier: item.budgetTier,
        });
        if (q !== selectedQuadrant) return false;
      }
      if (sourceFilter !== "all" && item.source !== sourceFilter) return false;
      if (budgetFilter !== "all" && item.budgetTier !== budgetFilter) return false;
      if (intentFilter !== "all" && item.intentType !== intentFilter) return false;
      if (item.painScore < minPain) return false;
      return true;
    });
  }, [
    evidence,
    selectedClusterEvidenceIds,
    selectedQuadrant,
    sourceFilter,
    budgetFilter,
    intentFilter,
    minPain,
  ]);

  const handleRetryScan = async (forceFresh = false) => {
    setIsRetrying(true);
    setRetryError(null);
    try {
      const response = await fetch(`/api/scans/${encodeURIComponent(scanId)}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ forceFresh }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Unable to queue scan.");
      if (result.scanId !== scanId) {
        router.push(`/app/search/${encodeURIComponent(result.scanId)}`);
        return;
      }
      await refresh();
    } catch (err) {
      setRetryError(err instanceof Error ? err.message : "Unable to queue scan.");
    } finally {
      setIsRetrying(false);
    }
  };

  const handleTrackConversation = async (evidenceId: string) => {
    setTrackingId(evidenceId);
    try {
      const res = await fetch("/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ evidenceItemId: evidenceId, status: "new" }),
      });
      const payload = (await res.json().catch(() => ({}))) as { conversation?: Conversation };
      if (res.ok && payload.conversation) {
        setEvidenceConversation(evidenceId, payload.conversation);
      }
    } finally {
      setTrackingId(null);
    }
  };

  if (isLoading) {
    return (
      <div className="text-muted-foreground flex items-center justify-center gap-2 py-24 text-sm">
        <Loader2 className="size-4 animate-spin" />
        Loading demand scan…
      </div>
    );
  }

  if (error || !scan) {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-red-300 bg-red-50 p-6 text-sm text-red-900">
        <p className="font-semibold">Unable to load scan</p>
        <p className="mt-1">{error ?? "Scan not found."}</p>
        <Button asChild variant="outline" size="sm" className="mt-4">
          <Link href="/app/new">Start a New Scan</Link>
        </Button>
      </div>
    );
  }

  const verdictStyle = scan.verdict ? VERDICT_STYLES[scan.verdict] : null;
  const defaultTone = product?.inferredIcpJson?.outreachTone ?? "helpful_direct";
  const entitlements = getPlanEntitlements(workspacePlanTier);
  const gatedView = applyPlanGatingToScan({
    planTier: workspacePlanTier,
    evidence: filteredEvidence,
    homepageAudit,
  });

  return (
    <div className="space-y-6">
      {retryError ? (
        <p role="alert">{retryError}</p>
      ) : scan.status === "failed" ? (
        <p role="alert">Scan failed. Your credit was restored. Try again.</p>
      ) : null}
      {/* Header & Export Actions */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary">Step 3 of 3 · Verified Demand</Badge>
            <Badge variant="outline" className="uppercase">
              {workspacePlanTier} plan
            </Badge>
            {isRunning ? (
              <Badge variant="outline" className="gap-1">
                <Loader2 className="size-3 animate-spin" />
                Streaming ({streamMode})
              </Badge>
            ) : null}
          </div>
          <h1 className="text-3xl font-bold tracking-tight">{product?.name ?? "Demand Scan"}</h1>
          {product?.canonicalUrl ? (
            <p className="text-muted-foreground text-xs">{product.canonicalUrl}</p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleRetryScan(true)}
            disabled={isRetrying || isRunning}
          >
            <RefreshCw className={`size-4 ${isRetrying ? "animate-spin" : ""}`} />
            Force Fresh Scan
          </Button>
          {scan.status === "draft" ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/app/search/${scanId}/problems`}>Edit Problems</Link>
            </Button>
          ) : null}
          <Button asChild variant="outline" size="sm">
            <a href={`/api/scans/${scanId}/export?format=csv`}>
              <Download className="size-4" />
              Export CSV
            </a>
          </Button>
          <Button asChild variant="outline" size="sm">
            <a href={`/api/scans/${scanId}/export?format=md`}>
              <Download className="size-4" />
              Export Markdown
            </a>
          </Button>
        </div>
      </div>

      {/* Share Validation Dossier Panel */}
      <ShareDossierPanel
        scanId={scanId}
        initialDossier={dossier}
        canShareDossier={entitlements.canShareDossier}
        onDossierChange={setDossier}
      />

      {/* Tab Navigation */}
      <div className="border-b" role="tablist" aria-label="Scan result sections">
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
            Proof &amp; Verdict ({evidence.length})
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
            Homepage Copy Audit
            {homepageAudit ? ` (${homepageAudit.mismatchesJson.length})` : ""}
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
        <div className="space-y-4">
          {gatedView.isCopyAuditPreview ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
              <div className="flex items-center gap-2">
                <Lock className="size-4 shrink-0" />
                <span>
                  <strong>Free Plan Preview:</strong> Showing 1 headline rewrite &amp; 1 mismatch.
                  Unlock {hiddenCopyAuditCount} additional quote-cited rewrites, mismatches, and
                  incumbent objections with Validation Pack ($29).
                </span>
              </div>
              <Button asChild size="sm" variant="outline">
                <Link href="/pricing">Unlock Full Copy Audit</Link>
              </Button>
            </div>
          ) : null}
          <HomepageAuditTab
            audit={gatedView.gatedHomepageAudit}
            evidenceById={evidenceById}
            isRunning={isRunning}
          />
        </div>
      ) : activeTab === "graveyard" ? (
        <CompetitorGraveyardTab
          competitors={competitors}
          evidence={evidence}
          outreachDrafts={outreachDrafts}
          conversations={conversations}
          defaultTone={defaultTone}
          onDraftsUpdated={setEvidenceDrafts}
          onTrackConversation={handleTrackConversation}
        />
      ) : (
        <div className="space-y-6">
          {/* Deterministic Verdict Banner */}
          {verdictStyle ? (
            <div className={`rounded-xl border p-5 ${verdictStyle.bannerClass}`}>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    {scan.isPartial ? (
                      <AlertTriangle className="size-5" />
                    ) : (
                      <CheckCircle2 className="size-5" />
                    )}
                    <span className="text-xl font-bold">Verdict: {verdictStyle.label}</span>
                  </div>
                  <p className="text-sm opacity-90">{verdictStyle.summary}</p>
                </div>

                <div className="flex items-center gap-6 text-sm">
                  <div>
                    <div className="text-xs opacity-75">Strong (Pain ≥ 4)</div>
                    <div className="text-2xl font-bold tabular-nums">{scan.strongCount}</div>
                  </div>
                  <div>
                    <div className="text-xs opacity-75">Budget Proof</div>
                    <div className="text-2xl font-bold tabular-nums">{scan.fundedCount}</div>
                  </div>
                  {scan.isPartial ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleRetryScan(false)}
                      disabled={isRetrying}
                    >
                      <RefreshCw className={`size-4 ${isRetrying ? "animate-spin" : ""}`} />
                      Free Retry
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-secondary/50 flex items-center justify-between rounded-xl border p-5">
              <div className="flex items-center gap-3">
                <Loader2 className="size-5 animate-spin" />
                <div>
                  <p className="text-sm font-semibold">
                    {scan.status === "draft"
                      ? "Scan is still in draft"
                      : "Progressive discovery in progress…"}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    Batch 1 streams verified proof cards as soon as Haiku finishes scoring;
                    remaining batches and Step E synthesis stream in parallel.
                  </p>
                </div>
              </div>
              {scan.status === "draft" ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void handleRetryScan(false)}
                  disabled={isRetrying}
                >
                  Run Scan Now
                </Button>
              ) : null}
            </div>
          )}

          {/* Live Source-Health Bar */}
          <SourceHealthBar sourceHealth={scan.sourceHealthJson ?? {}} isRunning={isRunning} />

          {/* Budget-Proof 2x2 Matrix */}
          <BudgetProofMatrix
            matrix={matrix}
            selectedQuadrant={selectedQuadrant}
            onSelectQuadrant={setSelectedQuadrant}
          />

          {/* Semantic Pain Theme Clusters */}
          <PainClustersSummary
            clusters={painClusters}
            selectedClusterId={selectedClusterId}
            onSelectCluster={setSelectedClusterId}
          />

          {/* Filter Controls */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-sm">
                <Filter className="size-4" />
                Filter Proof Cards ({filteredEvidence.length} of {evidence.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="space-y-1 text-xs">
                <span className="text-muted-foreground font-medium">Source</span>
                <select
                  value={sourceFilter}
                  onChange={(e) => setSourceFilter(e.target.value)}
                  className="border-input bg-background w-full rounded-md border px-2.5 py-1.5 text-sm"
                >
                  <option value="all">All sources</option>
                  {availableSources.map((src) => (
                    <option key={src} value={src}>
                      {src}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-muted-foreground font-medium">Budget Tier</span>
                <select
                  value={budgetFilter}
                  onChange={(e) => setBudgetFilter(e.target.value)}
                  className="border-input bg-background w-full rounded-md border px-2.5 py-1.5 text-sm"
                >
                  <option value="all">All budget tiers</option>
                  <option value="active_spend">Active Spend</option>
                  <option value="workaround">Costly Workaround</option>
                  <option value="none">No Budget Signal</option>
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-muted-foreground font-medium">Intent Type</span>
                <select
                  value={intentFilter}
                  onChange={(e) => setIntentFilter(e.target.value)}
                  className="border-input bg-background w-full rounded-md border px-2.5 py-1.5 text-sm"
                >
                  <option value="all">All intents</option>
                  <option value="seeking_alternative">Seeking Alternative</option>
                  <option value="comparing">Comparing</option>
                  <option value="workaround_request">Workaround Request</option>
                  <option value="venting">Venting</option>
                  <option value="other">Other</option>
                </select>
              </label>

              <label className="space-y-1 text-xs">
                <span className="text-muted-foreground font-medium">
                  Min Pain Score ({minPain}+)
                </span>
                <select
                  value={minPain}
                  onChange={(e) => setMinPain(Number(e.target.value))}
                  className="border-input bg-background w-full rounded-md border px-2.5 py-1.5 text-sm"
                >
                  <option value={1}>1+ (All)</option>
                  <option value={3}>3+ (Moderate+)</option>
                  <option value={4}>4+ (Strong only)</option>
                  <option value={5}>5 (Acute only)</option>
                </select>
              </label>
            </CardContent>
          </Card>

          {/* Ranked Proof Cards */}
          <section className="space-y-4">
            {filteredEvidence.length === 0 ? (
              <Card>
                <CardContent className="text-muted-foreground py-12 text-center text-sm">
                  {isRunning
                    ? "Waiting for Batch 1 verified proof cards to stream in…"
                    : "No verified proof cards match the current filters."}
                </CardContent>
              </Card>
            ) : (
              gatedView.visibleEvidence.map((item) => {
                const quadrant = classifyBudgetProofQuadrant({
                  painScore: item.painScore,
                  budgetTier: item.budgetTier,
                });
                const itemDrafts = outreachDrafts[item.id] ?? [];
                const tracked = conversations[item.id];
                const isDraftOpen = openDraftId === item.id;

                return (
                  <Card key={item.id}>
                    <CardContent className="space-y-3 pt-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge>Rank {item.leadRank}</Badge>
                          <Badge variant="secondary">Pain {item.painScore}/5</Badge>
                          <Badge variant="outline">{QUADRANT_META[quadrant].label}</Badge>
                          <Badge variant="outline" className="capitalize">
                            {item.source.replace(/_/g, " ")}
                          </Badge>
                          <Badge variant="outline" className="capitalize">
                            {item.intentType.replace(/_/g, " ")}
                          </Badge>
                        </div>
                        <span className="text-muted-foreground text-xs">
                          {formatRelativeDays(item.publishedAt)}
                        </span>
                      </div>

                      <blockquote className="bg-secondary/50 border-primary/40 flex gap-2.5 rounded-lg border-l-4 p-3.5 text-sm leading-relaxed">
                        <Quote className="text-muted-foreground mt-0.5 size-4 shrink-0" />
                        <span>&ldquo;{item.verifiedQuote}&rdquo;</span>
                      </blockquote>

                      {item.budgetQuote ? (
                        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs text-emerald-950">
                          <DollarSign className="mt-0.5 size-3.5 shrink-0" />
                          <div>
                            <span className="font-semibold capitalize">
                              {item.budgetTier.replace(/_/g, " ")} proof:{" "}
                            </span>
                            <span>&ldquo;{item.budgetQuote}&rdquo;</span>
                          </div>
                        </div>
                      ) : null}

                      {isDraftOpen ? (
                        <OutreachDraftPanel
                          evidenceId={item.id}
                          authorPublicLink={item.authorPublicLink}
                          drafts={itemDrafts}
                          defaultTone={defaultTone}
                          onDraftsUpdated={setEvidenceDrafts}
                        />
                      ) : null}

                      <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          {item.authorHandle ? (
                            item.authorPublicLink ? (
                              <a
                                href={item.authorPublicLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="hover:text-foreground underline underline-offset-4"
                              >
                                @{item.authorHandle}
                              </a>
                            ) : (
                              <span>@{item.authorHandle}</span>
                            )
                          ) : null}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setOpenDraftId(isDraftOpen ? null : item.id)}
                          >
                            <Sparkles className="size-3.5" />
                            {isDraftOpen ? "Hide Drafts" : `Outreach Drafts (${itemDrafts.length})`}
                          </Button>
                          {tracked ? (
                            <Button asChild size="sm" variant="secondary">
                              <Link href="/app/tracker">
                                Tracked: {tracked.status.replace(/_/g, " ")}
                              </Link>
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={trackingId === item.id}
                              onClick={() => handleTrackConversation(item.id)}
                            >
                              <MessageSquarePlus className="size-3.5" />
                              Track Conversation
                            </Button>
                          )}
                        </div>
                        <a
                          href={item.canonicalUrl}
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
              })
            )}
            {matrix.total > evidence.length ? (
              <Card className="border-amber-300 bg-amber-50/70">
                <CardContent className="flex flex-wrap items-center justify-between gap-4 py-5">
                  <div className="space-y-1 text-amber-950">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <Lock className="size-4" />
                      {matrix.total - evidence.length} more verified buyer proofs available
                    </div>
                    <p className="text-xs opacity-90">
                      Free plan shows the full deterministic verdict plus your top 5 ranked proofs.
                      Upgrade to Validation Pack ($29 one-time) to unlock all proofs, full Homepage
                      Copy Audit, and public Validation Dossiers.
                    </p>
                  </div>
                  <Button asChild size="sm">
                    <Link href="/pricing">Upgrade to Unlock All Proofs</Link>
                  </Button>
                </CardContent>
              </Card>
            ) : null}
          </section>
        </div>
      )}

      <NextStepBar
        title="Track your top buyer replies & automate weekly alerts"
        description="Save helpful public replies in Conversation Tracker for 4-day follow-up nudges, or turn on Weekly Pain Radar."
        primaryAction={{ label: "Open Conversation Tracker", href: "/app/tracker" }}
        secondaryAction={{ label: "Configure Weekly Radar", href: "/app/radar" }}
      />
    </div>
  );
}
