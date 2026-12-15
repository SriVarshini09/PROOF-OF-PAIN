"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Clock,
  CreditCard,
  Loader2,
  PlayCircle,
  Plus,
  ShieldCheck,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PlanDefinition } from "@/lib/billing/plans";

interface ScanHistoryRow {
  scanId: string;
  status: string;
  verdict: string | null;
  isPartial: boolean;
  strongCount: number;
  fundedCount: number;
  completedAt: string | null;
  createdAt: string;
  productId: string;
  productName: string;
  canonicalUrl: string;
}

interface WorkspaceMeResponse {
  user: { id: string; email: string | null } | null;
  workspace: {
    id: string;
    ownerUserId: string | null;
    planTier: "free" | "starter" | "pro" | "agency";
    creditsRemaining: number;
  } | null;
  plan: PlanDefinition;
  scans: ScanHistoryRow[];
}

const VERDICT_BADGE_LABELS: Record<string, string> = {
  go: "Go",
  go_hobby_risk: "Go (Hobby-Risk)",
  maybe: "Maybe",
  rethink: "Rethink",
  partial_scan: "Partial Scan",
};

export default function WorkspaceHistoryPage() {
  const [data, setData] = useState<WorkspaceMeResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadHistory() {
      try {
        const res = await fetch("/api/workspaces/me", { cache: "no-store" });
        if (!res.ok) {
          throw new Error(`Unable to load workspace history (HTTP ${res.status})`);
        }
        const payload = (await res.json()) as WorkspaceMeResponse;
        if (active) {
          setData(payload);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Unable to load history");
        }
      } finally {
        if (active) {
          setIsLoading(false);
        }
      }
    }
    void loadHistory();
    return () => {
      active = false;
    };
  }, []);

  if (isLoading) {
    return (
      <div className="text-muted-foreground flex items-center justify-center gap-2 py-24 text-sm">
        <Loader2 className="size-4 animate-spin" />
        Loading workspace history…
      </div>
    );
  }

  const workspace = data?.workspace ?? null;
  const user = data?.user ?? null;
  const scansList = data?.scans ?? [];
  const isOfflinePreview = Boolean(error && error.includes("HTTP 500"));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <Badge variant="secondary">Workspace History &amp; Credits</Badge>
          <h1 className="text-3xl font-bold tracking-tight">Your Demand Scans</h1>
          <p className="text-muted-foreground text-sm">
            Review past deterministic verdicts, manage scan credits, and reopen shareable dossiers.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href="/pricing">
              <CreditCard className="size-4" />
              Upgrade / Buy Credits
            </Link>
          </Button>
          <Button asChild size="sm">
            <Link href="/app/new">
              <Plus className="size-4" />
              New Scan
            </Link>
          </Button>
        </div>
      </div>

      {error ? (
        <div
          role="status"
          className={
            isOfflinePreview
              ? "rounded-xl border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs text-sky-950"
              : "rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900"
          }
        >
          {isOfflinePreview
            ? "Workspace history is currently offline in preview mode. Start a new scan or explore the interactive demo below."
            : error}
        </div>
      ) : null}

      {/* Plan & Credits Summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Active Plan</CardDescription>
            <CardTitle className="text-2xl">{data?.plan.name ?? "Free"}</CardTitle>
          </CardHeader>
          <CardContent className="text-muted-foreground text-xs">
            {data?.plan.tagline ?? "1 free Turnstile-protected demand check."}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Credits Remaining</CardDescription>
            <CardTitle className="text-2xl tabular-nums">
              {workspace?.creditsRemaining ?? 1}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-muted-foreground text-xs">
            24-hour cached checks and Partial Scan retries never deduct a credit.
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Account Status</CardDescription>
            <CardTitle className="text-lg">
              {user ? (user.email ?? "Signed in") : "Anonymous Session"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs">
            {user ? (
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <ShieldCheck className="size-3.5" />
                Workspace claimed &amp; synced
              </span>
            ) : (
              <Link
                href="/auth/login?next=/app/history"
                className="text-primary font-medium underline underline-offset-4"
              >
                Sign in to claim &amp; preserve scans
              </Link>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Scan History List */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Clock className="size-4" />
            Recent Scans ({scansList.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {scansList.length === 0 ? (
            <div className="mx-auto max-w-md space-y-4 py-10 text-center">
              <div className="bg-secondary mx-auto flex size-11 items-center justify-center rounded-full">
                <Clock className="text-muted-foreground size-5" />
              </div>
              <div className="space-y-1">
                <h2 className="text-base font-semibold">No demand scans yet</h2>
                <p className="text-muted-foreground text-xs leading-relaxed">
                  Paste your product URL to get a deterministic Go / Maybe / Rethink verdict,
                  Budget-Proof 2x2 Matrix, and verbatim buyer quotes in under 30 seconds.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <Button asChild size="sm">
                  <Link href="/app/new">
                    <Plus className="size-3.5" />
                    Start Your First Scan
                  </Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link href="/demo">
                    <PlayCircle className="size-3.5" />
                    Explore Interactive Demo
                  </Link>
                </Button>
              </div>
            </div>
          ) : (
            <div className="divide-y">
              {scansList.map((item) => (
                <div
                  key={item.scanId}
                  className="flex flex-wrap items-center justify-between gap-4 py-3.5"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/app/search/${item.scanId}`}
                        className="font-semibold hover:underline"
                      >
                        {item.productName}
                      </Link>
                      {item.verdict ? (
                        <Badge variant="secondary">
                          {VERDICT_BADGE_LABELS[item.verdict] ?? item.verdict}
                        </Badge>
                      ) : (
                        <Badge variant="outline">{item.status}</Badge>
                      )}
                    </div>
                    <p className="text-muted-foreground truncate text-xs">{item.canonicalUrl}</p>
                  </div>

                  <div className="flex items-center gap-5 text-xs">
                    <div className="text-right">
                      <div className="font-semibold tabular-nums">
                        {item.strongCount} strong · {item.fundedCount} funded
                      </div>
                      <div className="text-muted-foreground">
                        {new Date(item.createdAt).toLocaleDateString()}
                      </div>
                    </div>
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/app/search/${item.scanId}`}>
                        Open
                        <ArrowRight className="size-3.5" />
                      </Link>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
