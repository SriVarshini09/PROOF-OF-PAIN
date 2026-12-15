"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  Clock,
  FileCheck2,
  Loader2,
  MessageSquareText,
  PlayCircle,
  Plus,
  Radar,
  Search,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PlanDefinition } from "@/lib/billing/plans";
import type { WeeklyGoalProgress } from "@/lib/tracker/conversations";

interface ScanSummaryRow {
  scanId: string;
  status: string;
  verdict: string | null;
  strongCount: number;
  fundedCount: number;
  productName: string;
  canonicalUrl: string;
  createdAt: string;
}

interface WorkspaceMePayload {
  user: { id: string; email: string | null } | null;
  workspace: {
    id: string;
    planTier: "free" | "starter" | "pro" | "agency";
    creditsRemaining: number;
  } | null;
  plan?: PlanDefinition;
  scans: ScanSummaryRow[];
}

interface ConversationsPayload {
  conversations: Array<{ id: string; status: string }>;
  weeklyProgress: WeeklyGoalProgress;
}

interface RadarPayload {
  planTier: "free" | "starter" | "pro" | "agency";
  weeklyRadarEnabled: boolean;
  schedules: Array<{ id: string; productName: string; cadence: string }>;
}

interface DashboardState {
  workspace: WorkspaceMePayload["workspace"];
  planName: string;
  scans: ScanSummaryRow[];
  conversationCount: number;
  weeklyProgress: WeeklyGoalProgress;
  radarSchedulesCount: number;
  radarEnabled: boolean;
  isPreviewFallback: boolean;
}

const DEFAULT_PROGRESS: WeeklyGoalProgress = {
  weeklyGoal: 10,
  completedThisWeek: 0,
  percentComplete: 0,
  overdueFollowUps: 0,
  dueSoonFollowUps: 0,
};

const VERDICT_LABELS: Record<string, string> = {
  go: "Go",
  go_hobby_risk: "Go (Hobby-Risk)",
  maybe: "Maybe",
  rethink: "Rethink",
  partial_scan: "Partial Scan",
};

export default function CommandDashboardPage() {
  const [state, setState] = useState<DashboardState>({
    workspace: null,
    planName: "Free",
    scans: [],
    conversationCount: 0,
    weeklyProgress: DEFAULT_PROGRESS,
    radarSchedulesCount: 0,
    radarEnabled: false,
    isPreviewFallback: false,
  });
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function loadDashboard() {
      const [wsRes, convRes, radarRes] = await Promise.allSettled([
        fetch("/api/workspaces/me", { cache: "no-store" }),
        fetch("/api/conversations", { cache: "no-store" }),
        fetch("/api/radar", { cache: "no-store" }),
      ]);

      let workspace: WorkspaceMePayload["workspace"] = null;
      let planName = "Free";
      let scans: ScanSummaryRow[] = [];
      let conversationCount = 0;
      let weeklyProgress: WeeklyGoalProgress = DEFAULT_PROGRESS;
      let radarSchedulesCount = 0;
      let radarEnabled = false;
      let anySuccess = false;

      if (wsRes.status === "fulfilled" && wsRes.value.ok) {
        const data = (await wsRes.value.json()) as WorkspaceMePayload;
        workspace = data.workspace;
        planName = data.plan?.name ?? "Free";
        scans = data.scans ?? [];
        anySuccess = true;
      }

      if (convRes.status === "fulfilled" && convRes.value.ok) {
        const data = (await convRes.value.json()) as ConversationsPayload;
        conversationCount = data.conversations?.length ?? 0;
        weeklyProgress = data.weeklyProgress ?? DEFAULT_PROGRESS;
        anySuccess = true;
      }

      if (radarRes.status === "fulfilled" && radarRes.value.ok) {
        const data = (await radarRes.value.json()) as RadarPayload;
        radarSchedulesCount = data.schedules?.length ?? 0;
        radarEnabled = data.weeklyRadarEnabled ?? false;
        anySuccess = true;
      }

      if (active) {
        setState({
          workspace,
          planName,
          scans,
          conversationCount,
          weeklyProgress,
          radarSchedulesCount,
          radarEnabled,
          isPreviewFallback: !anySuccess,
        });
        setIsLoading(false);
      }
    }

    void loadDashboard();
    return () => {
      active = false;
    };
  }, []);

  const latestScan = state.scans[0] ?? null;
  const completedScan =
    state.scans.find((s) => s.status === "completed" || Boolean(s.verdict)) ?? null;
  const dueFollowUps =
    state.weeklyProgress.overdueFollowUps + state.weeklyProgress.dueSoonFollowUps;

  const heroMode: "follow_ups" | "cold_start" | "verdict_ready" | "radar_upsell" =
    dueFollowUps > 0
      ? "follow_ups"
      : state.scans.length === 0
        ? "cold_start"
        : completedScan && state.conversationCount >= 3 && state.radarSchedulesCount === 0
          ? "radar_upsell"
          : completedScan
            ? "verdict_ready"
            : "cold_start";

  const copyAuditHref = completedScan
    ? `/app/search/${completedScan.scanId}?tab=homepage_audit`
    : "/demo";
  const dossierHref = completedScan
    ? `/app/search/${completedScan.scanId}`
    : "/dossier/soc2-automation";

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <Badge variant="secondary">Command Dashboard</Badge>
          <h1 className="text-3xl font-bold tracking-tight">Welcome to Proof of Pain</h1>
          <p className="text-muted-foreground text-sm">
            Everything you need to verify commercial demand, fix positioning, and convert public
            buyer threads—in one place.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="gap-1.5 px-3 py-1.5 text-xs">
            <span>{state.planName}</span>
            <span>·</span>
            <span className="tabular-nums">
              {state.workspace?.creditsRemaining ?? 1} credit
              {(state.workspace?.creditsRemaining ?? 1) === 1 ? "" : "s"} left
            </span>
          </Badge>
          <Button asChild size="sm">
            <Link href="/app/new">
              <Plus className="size-4" />
              New Scan
            </Link>
          </Button>
        </div>
      </div>

      {/* Dynamic "What to Do Next" Hero Action Card */}
      {isLoading ? (
        <Card className="border-primary/20 bg-secondary/30">
          <CardContent className="text-muted-foreground flex items-center justify-center gap-2 py-10 text-sm">
            <Loader2 className="size-4 animate-spin" />
            Checking your workspace state…
          </CardContent>
        </Card>
      ) : heroMode === "follow_ups" ? (
        <Card className="border-amber-300 bg-amber-50/70">
          <CardHeader className="space-y-2">
            <Badge className="w-fit bg-amber-600 text-white hover:bg-amber-600">
              <Clock className="mr-1 size-3.5" />
              What to Do Next · Follow-ups Due
            </Badge>
            <CardTitle className="text-2xl text-amber-950">
              {dueFollowUps} follow-up{dueFollowUps === 1 ? "" : "s"} due today
            </CardTitle>
            <CardDescription className="text-sm text-amber-900">
              You have warm buyer threads waiting for a 4-day check-in. Timely follow-ups are where
              most booked calls happen.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3">
            <Button asChild size="lg">
              <Link href="/app/tracker">
                Open Conversation Tracker
                <ArrowRight className="size-4" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link href="/app/new">Start New Scan</Link>
            </Button>
          </CardContent>
        </Card>
      ) : heroMode === "verdict_ready" && completedScan ? (
        <Card className="border-emerald-300 bg-emerald-50/60">
          <CardHeader className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">
                <CheckCircle2 className="mr-1 size-3.5" />
                What to Do Next · Verdict:{" "}
                {completedScan.verdict
                  ? (VERDICT_LABELS[completedScan.verdict] ?? completedScan.verdict)
                  : "Ready"}
              </Badge>
              <span className="text-muted-foreground text-xs">
                Latest scan: {completedScan.productName} ({completedScan.strongCount} strong ·{" "}
                {completedScan.fundedCount} budget proofs)
              </span>
            </div>
            <CardTitle className="text-2xl text-emerald-950">
              Your verdict is ready — here&apos;s your next 3 moves
            </CardTitle>
            <CardDescription className="text-sm text-emerald-900">
              Turn your verified quotes into sharper homepage copy, real buyer replies, and a
              shareable proof link.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-2.5 sm:grid-cols-2">
              <Link
                href={`/app/search/${completedScan.scanId}`}
                className="bg-background hover:border-primary/50 flex items-center justify-between gap-3 rounded-lg border p-3 text-xs transition"
              >
                <div className="flex items-center gap-2.5">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 font-bold text-emerald-800">
                    1
                  </span>
                  <span className="font-medium">Review Verdict &amp; Funded Pain</span>
                </div>
                <ArrowRight className="text-muted-foreground size-3.5 shrink-0" />
              </Link>
              <Link
                href={`/app/search/${completedScan.scanId}?tab=homepage_audit`}
                className="bg-background hover:border-primary/50 flex items-center justify-between gap-3 rounded-lg border p-3 text-xs transition"
              >
                <div className="flex items-center gap-2.5">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 font-bold text-emerald-800">
                    2
                  </span>
                  <span className="font-medium">Apply Homepage Copy Rewrites</span>
                </div>
                <ArrowRight className="text-muted-foreground size-3.5 shrink-0" />
              </Link>
              <Link
                href="/app/tracker"
                className="bg-background hover:border-primary/50 flex items-center justify-between gap-3 rounded-lg border p-3 text-xs transition"
              >
                <div className="flex items-center gap-2.5">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 font-bold text-emerald-800">
                    3
                  </span>
                  <span className="font-medium">Send &amp; Track 3 Helpful Replies</span>
                </div>
                <ArrowRight className="text-muted-foreground size-3.5 shrink-0" />
              </Link>
              <Link
                href={`/app/search/${completedScan.scanId}`}
                className="bg-background hover:border-primary/50 flex items-center justify-between gap-3 rounded-lg border p-3 text-xs transition"
              >
                <div className="flex items-center gap-2.5">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 font-bold text-emerald-800">
                    4
                  </span>
                  <span className="font-medium">Share Validation Dossier</span>
                </div>
                <ArrowRight className="text-muted-foreground size-3.5 shrink-0" />
              </Link>
            </div>
          </CardContent>
        </Card>
      ) : heroMode === "radar_upsell" ? (
        <Card className="border-indigo-200 bg-indigo-50/60">
          <CardHeader className="space-y-2">
            <Badge className="w-fit bg-indigo-600 text-white hover:bg-indigo-600">
              <Bell className="mr-1 size-3.5" />
              What to Do Next · Automate Discovery
            </Badge>
            <CardTitle className="text-2xl text-indigo-950">Turn on Weekly Pain Radar</CardTitle>
            <CardDescription className="text-sm text-indigo-900">
              You&apos;ve validated demand and started outreach. Automate a 7-day digest of fresh
              high-budget buyer threads and Competitor Graveyard alerts via email or Slack.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3">
            <Button asChild size="lg">
              <Link href="/app/radar">
                Configure Weekly Radar
                <ArrowRight className="size-4" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link href="/app/new">Run Another Scan</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card className="border-primary/25 via-background to-secondary/40 bg-gradient-to-br from-emerald-50/60">
          <CardHeader className="space-y-2">
            <Badge className="w-fit bg-emerald-600 text-white hover:bg-emerald-600">
              <Sparkles className="mr-1 size-3.5" />
              What to Do Next · Step 1
            </Badge>
            <CardTitle className="text-2xl sm:text-3xl">
              Run your first 30-second demand scan
            </CardTitle>
            <CardDescription className="max-w-2xl text-sm">
              Paste your product URL or plain-English idea. We extract your ICP, scan strictly
              public non-social buyer venues from the last 90 days, lock every quote verbatim, and
              output a deterministic Go / Maybe / Rethink verdict.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-wrap items-center gap-3">
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link href="/app/new">
                  Start New Scan
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
                <Link href="/demo">
                  <PlayCircle className="size-4" />
                  Explore Live Demo
                </Link>
              </Button>
            </div>

            <div className="grid gap-2 text-xs sm:grid-cols-3">
              <div className="bg-background/90 flex items-center gap-2 rounded-lg border px-3 py-2">
                <span className="bg-primary text-primary-foreground flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold">
                  1
                </span>
                <span className="font-medium">Paste URL or description</span>
              </div>
              <div className="bg-background/90 flex items-center gap-2 rounded-lg border px-3 py-2">
                <span className="bg-secondary text-foreground flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold">
                  2
                </span>
                <span className="font-medium">Review ICP &amp; problems</span>
              </div>
              <div className="bg-background/90 flex items-center gap-2 rounded-lg border px-3 py-2">
                <span className="bg-secondary text-foreground flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold">
                  3
                </span>
                <span className="font-medium">Get Verdict + Outreach Drafts</span>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 5-Card Module Grid: Your Workspace at a Glance */}
      <section className="space-y-4" aria-labelledby="workspace-modules-heading">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 id="workspace-modules-heading" className="text-xl font-bold tracking-tight">
              Your Workspace at a Glance
            </h2>
            <p className="text-muted-foreground text-xs">
              Every core Proof of Pain workflow, organized by what you want to accomplish.
            </p>
          </div>
          {state.isPreviewFallback ? (
            <span className="text-muted-foreground text-xs">
              Preview mode · Connect database to persist live workspace data
            </span>
          ) : null}
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {/* 1. Demand Scans */}
          <Card className="flex flex-col justify-between">
            <CardHeader className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="bg-secondary flex size-9 items-center justify-center rounded-lg">
                  <Search className="size-4" />
                </div>
                <Badge variant="secondary" className="whitespace-nowrap">
                  {state.scans.length} scan{state.scans.length === 1 ? "" : "s"}
                </Badge>
              </div>
              <CardTitle className="text-base">Demand Scans</CardTitle>
              <CardDescription className="text-xs leading-relaxed">
                Run a 30s scan across HN, GitHub, Stack Exchange &amp; Exa for a deterministic Go /
                Maybe / Rethink verdict.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-2 pt-0">
              <Button asChild size="sm" className="flex-1">
                <Link href="/app/new">
                  Start New Scan
                  <ArrowRight className="size-3.5" />
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href="/app/history">History</Link>
              </Button>
            </CardContent>
          </Card>

          {/* 2. Homepage Copy Audit */}
          <Card className="flex flex-col justify-between">
            <CardHeader className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="bg-secondary flex size-9 items-center justify-center rounded-lg">
                  <Sparkles className="size-4" />
                </div>
                <Badge variant="outline" className="whitespace-nowrap">
                  {completedScan ? "Ready on latest scan" : "Demo available"}
                </Badge>
              </div>
              <CardTitle className="text-base">Homepage Copy Audit</CardTitle>
              <CardDescription className="text-xs leading-relaxed">
                Fix jargon on your live landing page using verbatim buyer quotes and cite-backed
                hero rewrites.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-0">
              <Button asChild variant="outline" size="sm" className="w-full">
                <Link href={copyAuditHref}>
                  {completedScan ? "Open Copy Audit" : "Inspect Sample Copy Audit"}
                  <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            </CardContent>
          </Card>

          {/* 3. Outreach & Tracker */}
          <Card className="flex flex-col justify-between">
            <CardHeader className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="bg-secondary flex size-9 items-center justify-center rounded-lg">
                  <MessageSquareText className="size-4" />
                </div>
                <Badge
                  variant={dueFollowUps > 0 ? "destructive" : "secondary"}
                  className="whitespace-nowrap tabular-nums"
                >
                  {dueFollowUps > 0
                    ? `${dueFollowUps} due`
                    : `${state.weeklyProgress.completedThisWeek} / ${state.weeklyProgress.weeklyGoal} this week`}
                </Badge>
              </div>
              <CardTitle className="text-base">Outreach &amp; Tracker</CardTitle>
              <CardDescription className="text-xs leading-relaxed">
                Track spam-safe public replies and warm notes from Sent to Paid with automatic 4-day
                follow-up nudges.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-0">
              <Button asChild variant="outline" size="sm" className="w-full">
                <Link href="/app/tracker">
                  Open Tracker
                  <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            </CardContent>
          </Card>

          {/* 4. Weekly Pain & Competitor Radar */}
          <Card className="flex flex-col justify-between">
            <CardHeader className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="bg-secondary flex size-9 items-center justify-center rounded-lg">
                  <Radar className="size-4" />
                </div>
                <Badge variant="secondary" className="whitespace-nowrap">
                  {state.radarSchedulesCount > 0
                    ? `${state.radarSchedulesCount} active`
                    : "0 active"}
                </Badge>
              </div>
              <CardTitle className="text-base">Weekly Pain &amp; Competitor Radar</CardTitle>
              <CardDescription className="text-xs leading-relaxed">
                Get automated 7-day high-budget buyer deltas and abandoned competitor GitHub issue
                alerts in Email or Slack.
              </CardDescription>
            </CardHeader>
            <CardContent className="pt-0">
              <Button asChild variant="outline" size="sm" className="w-full">
                <Link href="/app/radar">
                  Configure Radar
                  <ArrowRight className="size-3.5" />
                </Link>
              </Button>
            </CardContent>
          </Card>

          {/* 5. Validation Dossiers */}
          <Card className="flex flex-col justify-between md:col-span-2 lg:col-span-2">
            <CardHeader className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="bg-secondary flex size-9 items-center justify-center rounded-lg">
                  <FileCheck2 className="size-4" />
                </div>
                <Badge variant="outline" className="whitespace-nowrap">
                  {latestScan ? "Ready to publish" : "Flagship examples live"}
                </Badge>
              </div>
              <CardTitle className="text-base">Validation Dossiers</CardTitle>
              <CardDescription className="text-xs leading-relaxed">
                Publish timestamped, shareable proof links and downloadable PDFs with dynamic OG
                cards for investor decks, co-founders, and agency clients.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-center gap-2 pt-0">
              <Button asChild variant="outline" size="sm">
                <Link href={dossierHref}>
                  {completedScan ? "Publish from Latest Scan" : "View SOC 2 Flagship Dossier"}
                  <ArrowRight className="size-3.5" />
                </Link>
              </Button>
              <Button asChild variant="ghost" size="sm">
                <Link href="/demo">Explore Interactive Demo</Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </section>
    </div>
  );
}
