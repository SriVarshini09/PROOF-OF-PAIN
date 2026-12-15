"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  Eye,
  Lock,
  Mail,
  Play,
  PlayCircle,
  Plus,
  Radar,
  Trash2,
} from "lucide-react";
import { NextStepBar } from "@/components/NextStepBar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  buildRadarDigest,
  buildSlackBlockKitPayload,
  renderRadarEmailHtml,
} from "@/lib/radar/digest";

interface RadarScheduleRow {
  id: string;
  productId: string;
  productName: string;
  canonicalUrl: string;
  cadence: "weekly" | "daily";
  emailEnabled: boolean;
  slackWebhookUrl: string | null;
  lastRunAt: string | null;
  nextRunAt: string | null;
}

interface WorkspaceProductRow {
  id: string;
  name: string;
  canonicalUrl: string;
}

interface RadarApiResponse {
  planTier: "free" | "starter" | "pro" | "agency";
  weeklyRadarEnabled: boolean;
  schedules: RadarScheduleRow[];
  products: WorkspaceProductRow[];
}

function formatDateTime(iso: string | null): string {
  if (!iso) return "Not scheduled yet";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function RadarManager() {
  const [data, setData] = useState<RadarApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [selectedProductId, setSelectedProductId] = useState("");
  const [cadence, setCadence] = useState<"weekly" | "daily">("weekly");
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [slackWebhookUrl, setSlackWebhookUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<"email" | "slack" | null>(null);

  useEffect(() => {
    let active = true;
    async function loadRadar() {
      try {
        const res = await fetch("/api/radar", { cache: "no-store" });
        if (!res.ok) {
          throw new Error(`Failed to load Radar schedules (HTTP ${res.status})`);
        }
        const json = (await res.json()) as RadarApiResponse;
        if (active) {
          setData(json);
          if (json.products.length > 0) {
            setSelectedProductId(json.products[0]!.id);
          }
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load Radar settings");
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    void loadRadar();
    return () => {
      active = false;
    };
  }, []);

  const sampleDigestPreview = useMemo(() => {
    const productName =
      data?.products.find((p) => p.id === selectedProductId)?.name ??
      data?.schedules[0]?.productName ??
      "SOC 2 Automation (AuditPulse)";
    const now = new Date();
    const digest = buildRadarDigest({
      productId: selectedProductId || "preview-product",
      productName,
      cadence,
      now,
      candidates: [
        {
          id: "preview-1",
          source: "hacker_news",
          canonicalUrl: "https://news.ycombinator.com/item?id=42910101",
          authorHandle: "cto_meridian",
          publishedAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
          verifiedQuote:
            "We are paying $18,000 a year for Vanta and still spent 40 engineering hours last week taking manual AWS IAM screenshots for our SOC 2 Type II renewal.",
          painScore: 5,
          budgetTier: "active_spend",
          budgetQuote: "We are paying $18,000 a year for Vanta",
          intentType: "seeking_alternative",
          leadRank: 96,
        },
        {
          id: "preview-2",
          source: "github",
          canonicalUrl: "https://github.com/vanta-inc/compliance-agent/issues/612",
          authorHandle: "sre-kendra",
          publishedAt: new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000),
          verifiedQuote:
            "This GitHub Actions evidence sync issue has been open with wontfix for 5 months. Our enterprise audit deadline is next month and we are evaluating alternatives.",
          painScore: 5,
          budgetTier: "workaround",
          budgetQuote: "Our enterprise audit deadline is next month",
          intentType: "seeking_alternative",
          leadRank: 92,
          isCompetitorGraveyard: true,
          competitorName: "Vanta",
        },
        {
          id: "preview-3",
          source: "hacker_news",
          canonicalUrl: "https://news.ycombinator.com/item?id=42910205",
          authorHandle: "devsec_rohan",
          publishedAt: new Date(now.getTime() - 4 * 24 * 60 * 60 * 1000),
          verifiedQuote:
            "Drata quoted us $24k/yr just to add ISO 27001 and multi-region AWS accounts. Has anyone switched to a developer-first compliance tool?",
          painScore: 5,
          budgetTier: "active_spend",
          budgetQuote: "Drata quoted us $24k/yr just to add ISO 27001",
          intentType: "seeking_alternative",
          leadRank: 90,
          competitorName: "Drata",
        },
      ],
    });
    return {
      digest,
      email: renderRadarEmailHtml(digest),
      slack: buildSlackBlockKitPayload(digest),
    };
  }, [data, selectedProductId, cadence]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProductId) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);

    try {
      const res = await fetch("/api/radar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: selectedProductId,
          cadence,
          emailEnabled,
          slackWebhookUrl: slackWebhookUrl.trim() || null,
        }),
      });
      const json = (await res.json()) as { schedule?: RadarScheduleRow; error?: string };
      if (!res.ok || !json.schedule) {
        setError(json.error ?? "Failed to create Radar schedule");
        return;
      }

      setData((prev) =>
        prev ? { ...prev, schedules: [json.schedule!, ...prev.schedules] } : prev
      );
      setSlackWebhookUrl("");
      setNotice("Radar schedule created and queued for automatic 7-day delta digests.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create schedule");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleCadence = async (row: RadarScheduleRow) => {
    const nextCadence = row.cadence === "weekly" ? "daily" : "weekly";
    setBusyId(row.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/radar/${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cadence: nextCadence }),
      });
      const json = (await res.json()) as { schedule?: RadarScheduleRow; error?: string };
      if (!res.ok || !json.schedule) {
        setError(json.error ?? "Failed to update cadence");
        return;
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              schedules: prev.schedules.map((s) => (s.id === row.id ? json.schedule! : s)),
            }
          : prev
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleTriggerNow = async (row: RadarScheduleRow) => {
    setBusyId(row.id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/radar/${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ triggerNow: true }),
      });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(json.error ?? "Failed to trigger Radar digest");
        return;
      }
      setNotice(`Triggered immediate 7-day delta Radar run for ${row.productName}.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (id: string) => {
    setBusyId(id);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/radar/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setError(json.error ?? "Failed to delete schedule");
        return;
      }
      setData((prev) =>
        prev ? { ...prev, schedules: prev.schedules.filter((s) => s.id !== id) } : prev
      );
      setNotice("Radar schedule removed.");
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <Card>
        <CardContent className="text-muted-foreground py-12 text-center text-sm">
          Loading Pain &amp; Competitor Radar schedules…
        </CardContent>
      </Card>
    );
  }

  const entitled = Boolean(data?.weeklyRadarEnabled);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <Radar className="size-4" />
            Automated 7-Day Buyer Delta &amp; Competitor Switching Radar
          </div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            Weekly Pain &amp; Competitor Radar
          </h1>
          <p className="text-muted-foreground max-w-2xl text-sm">
            Receive the top 3–5 fresh high-budget buyer threads plus Competitor Graveyard and
            pricing-shock alerts via email (Resend) or Slack Block Kit.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant={previewMode === "email" ? "default" : "outline"}
            size="sm"
            onClick={() => setPreviewMode((m) => (m === "email" ? null : "email"))}
          >
            <Eye className="size-3.5" />
            Email Preview
          </Button>
          <Button
            type="button"
            variant={previewMode === "slack" ? "default" : "outline"}
            size="sm"
            onClick={() => setPreviewMode((m) => (m === "slack" ? null : "slack"))}
          >
            <Bell className="size-3.5" />
            Slack Preview
          </Button>
        </div>
      </div>

      {!entitled ? (
        <Card className="border-amber-300 bg-amber-50/70">
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <CardTitle className="inline-flex items-center gap-2 text-base text-amber-950">
                <Lock className="size-4" />
                Growth / Radar ($49/mo) or Studio / Agency ($149/mo) required
              </CardTitle>
              <CardDescription className="text-xs text-amber-900">
                Your workspace is currently on the{" "}
                <strong className="uppercase">{data?.planTier ?? "free"}</strong> plan. Upgrade to
                enable automated weekly/daily Radar digests and Slack alerts. You can still inspect
                the digest preview above.
              </CardDescription>
            </div>
            <Button asChild size="sm">
              <Link href="/pricing">Upgrade to Growth / Radar</Link>
            </Button>
          </CardHeader>
        </Card>
      ) : null}

      {error ? (
        <div
          role="status"
          className={
            error.includes("HTTP 500")
              ? "rounded-lg border border-sky-200 bg-sky-50/70 px-4 py-3 text-xs text-sky-950"
              : "rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
          }
        >
          {error.includes("HTTP 500")
            ? "Radar schedule storage is offline in preview mode. Use Email Preview or Slack Preview above to inspect a live sample digest."
            : error}
        </div>
      ) : null}

      {notice ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-900">
          {notice}
        </div>
      ) : null}

      {/* Digest Preview */}
      {previewMode === "email" ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Sample HTML Email Digest Preview</CardTitle>
            <CardDescription className="text-xs">
              Subject: <span className="font-medium">{sampleDigestPreview.email.subject}</span>
            </CardDescription>
          </CardHeader>
          <CardContent>
            <iframe
              title="Radar email digest preview"
              srcDoc={sampleDigestPreview.email.html}
              sandbox=""
              className="h-[460px] w-full rounded-lg border bg-white"
            />
          </CardContent>
        </Card>
      ) : null}

      {previewMode === "slack" ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Sample Slack Block Kit Payload</CardTitle>
            <CardDescription className="text-xs">
              Delivered via SSRF-validated <code>hooks.slack.com</code> incoming webhook.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <pre className="bg-secondary/60 max-h-[380px] overflow-auto rounded-lg border p-4 text-xs">
              {JSON.stringify(sampleDigestPreview.slack, null, 2)}
            </pre>
          </CardContent>
        </Card>
      ) : null}

      {/* Create Schedule Form */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Configure Radar Schedule</CardTitle>
          <CardDescription className="text-xs">
            Attach a weekly or daily 7-day delta digest to any scanned product in your workspace.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!data || data.products.length === 0 ? (
            <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed p-4 text-xs">
              <span>
                Run your first product demand check before attaching a weekly or daily Radar
                schedule.
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <Button asChild size="sm">
                  <Link href="/app/new">Start a Demand Scan</Link>
                </Button>
                <Button asChild size="sm" variant="outline">
                  <Link href="/demo">
                    <PlayCircle className="size-3.5" />
                    Explore Demo
                  </Link>
                </Button>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleCreate(e)} className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-xs font-medium" htmlFor="radar-product">
                  Product
                </label>
                <select
                  id="radar-product"
                  value={selectedProductId}
                  onChange={(e) => setSelectedProductId(e.target.value)}
                  disabled={!entitled || submitting}
                  className="bg-background w-full rounded-md border px-3 py-2 text-xs"
                >
                  {data?.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.canonicalUrl})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium" htmlFor="radar-cadence">
                  Cadence
                </label>
                <select
                  id="radar-cadence"
                  value={cadence}
                  onChange={(e) => setCadence(e.target.value as "weekly" | "daily")}
                  disabled={!entitled || submitting}
                  className="bg-background w-full rounded-md border px-3 py-2 text-xs"
                >
                  <option value="weekly">Weekly (every 7 days)</option>
                  <option value="daily">Daily (every 24 hours)</option>
                </select>
              </div>

              <div className="space-y-1.5 md:col-span-2">
                <label className="text-xs font-medium" htmlFor="radar-slack">
                  Slack Incoming Webhook URL (optional, must be https://hooks.slack.com/services/…)
                </label>
                <input
                  id="radar-slack"
                  type="url"
                  placeholder="https://hooks.slack.com/services/<team>/<bot>/<token>"
                  value={slackWebhookUrl}
                  onChange={(e) => setSlackWebhookUrl(e.target.value)}
                  disabled={!entitled || submitting}
                  className="bg-background w-full rounded-md border px-3 py-2 text-xs"
                />
              </div>

              <div className="flex items-center justify-between gap-4 md:col-span-2">
                <label className="inline-flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={emailEnabled}
                    onChange={(e) => setEmailEnabled(e.target.checked)}
                    disabled={!entitled || submitting}
                    className="size-4 rounded border"
                  />
                  <Mail className="size-3.5" />
                  Send HTML email digest via Resend
                </label>

                <Button
                  type="submit"
                  size="sm"
                  disabled={!entitled || submitting || !selectedProductId}
                >
                  <Plus className="size-3.5" />
                  {submitting ? "Saving…" : "Create Radar Schedule"}
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      {/* Active Schedules */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">
          Active Radar Schedules ({data?.schedules.length ?? 0})
        </h2>

        {!data || data.schedules.length === 0 ? (
          <Card>
            <CardContent className="mx-auto max-w-md space-y-3 py-10 text-center">
              <div className="bg-secondary mx-auto flex size-10 items-center justify-center rounded-full">
                <Radar className="text-muted-foreground size-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-semibold">No Radar schedules configured yet</h3>
                <p className="text-muted-foreground text-xs leading-relaxed">
                  Once you scan a product, attach a Weekly or Daily Radar digest to receive fresh
                  high-budget buyer threads and Competitor Graveyard alerts automatically.
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                <Button asChild size="sm">
                  <Link href="/app/new">Start Your First Scan</Link>
                </Button>
                <Button asChild size="sm" variant="outline">
                  <Link href="/demo">Explore Demo</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-3">
            {data.schedules.map((row) => (
              <Card key={row.id}>
                <CardContent className="flex flex-wrap items-center justify-between gap-4 pt-5">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">{row.productName}</span>
                      <Badge variant="secondary" className="uppercase">
                        {row.cadence}
                      </Badge>
                      {row.emailEnabled ? (
                        <Badge variant="outline" className="gap-1">
                          <Mail className="size-3" />
                          Email
                        </Badge>
                      ) : null}
                      {row.slackWebhookUrl ? (
                        <Badge variant="outline" className="gap-1 text-emerald-700">
                          <CheckCircle2 className="size-3" />
                          Slack Connected
                        </Badge>
                      ) : null}
                    </div>
                    <div className="text-muted-foreground flex flex-wrap items-center gap-4 text-xs">
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock className="size-3.5" />
                        Next run: {formatDateTime(row.nextRunAt)}
                      </span>
                      <span>Last run: {formatDateTime(row.lastRunAt)}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busyId === row.id || !entitled}
                      onClick={() => void handleToggleCadence(row)}
                    >
                      Switch to {row.cadence === "weekly" ? "Daily" : "Weekly"}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busyId === row.id || !entitled}
                      onClick={() => void handleTriggerNow(row)}
                    >
                      <Play className="size-3.5" />
                      Run Now
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={busyId === row.id}
                      onClick={() => void handleDelete(row.id)}
                      aria-label={`Delete radar schedule for ${row.productName}`}
                    >
                      <Trash2 className="size-3.5 text-red-600" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <NextStepBar
        title="Keep outreach moving in Conversation Tracker"
        description="Log replies, follow up on 4-day nudges, or run a fresh demand scan for another product."
        primaryAction={{ label: "Open Conversation Tracker", href: "/app/tracker" }}
        secondaryAction={{ label: "Back to Dashboard", href: "/app" }}
      />
    </div>
  );
}
