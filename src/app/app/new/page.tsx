"use client";

import { Suspense, useCallback, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowRight,
  Loader2,
  Plus,
  Trash2,
  Globe,
  FileText,
  Sparkles,
  PlayCircle,
} from "lucide-react";
import { TurnstileWidget } from "@/components/TurnstileWidget";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface CompetitorDraft {
  name: string;
  url: string;
  githubRepo: string;
  trackGraveyard: boolean;
}

const SAMPLE_URLS = [
  { label: "Supabase", url: "https://supabase.com", repo: "supabase/supabase" },
  { label: "PostHog", url: "https://posthog.com", repo: "PostHog/posthog" },
  { label: "Linear", url: "https://linear.app", repo: "" },
  { label: "Resend", url: "https://resend.com", repo: "resend/resend-node" },
] as const;

function NewScanForm() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const initialUrl = searchParams.get("url") ?? "";
  const initialPrefill = searchParams.get("prefill") ?? "";
  const initialPhrases = searchParams.get("phrases") ?? "";
  const fromWhatWorked = searchParams.get("from") === "what-worked";

  const [url, setUrl] = useState(initialUrl);
  const [description, setDescription] = useState(() => {
    if (initialPrefill) return initialPrefill;
    if (initialPhrases) return `High-converting buyer search phrases: ${initialPhrases}`;
    return "";
  });
  const [competitors, setCompetitors] = useState<CompetitorDraft[]>([]);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [challenge, setChallenge] = useState(0);
  const [forceFresh, setForceFresh] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [gateAction, setGateAction] = useState<"auth" | "upgrade" | null>(null);

  const handleTurnstileToken = useCallback((token: string | null) => {
    setTurnstileToken(token);
  }, []);

  const addCompetitor = () => {
    if (competitors.length >= 5) return;
    setCompetitors((prev) => [
      ...prev,
      { name: "", url: "", githubRepo: "", trackGraveyard: true },
    ]);
  };

  const updateCompetitor = (index: number, patch: Partial<CompetitorDraft>) => {
    setCompetitors((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const removeCompetitor = (index: number) => {
    setCompetitors((prev) => prev.filter((_, i) => i !== index));
  };

  const applySample = (sample: (typeof SAMPLE_URLS)[number]) => {
    setUrl(sample.url);
    setError(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setGateAction(null);

    const trimmedUrl = url.trim();
    const trimmedDesc = description.trim();
    if (!trimmedUrl && !trimmedDesc) {
      setError("Enter a product URL or a product description to begin.");
      return;
    }

    if (trimmedUrl && !/^https?:\/\//i.test(trimmedUrl)) {
      setError("Product URL must start with https:// or http://");
      return;
    }

    const cleanedCompetitors = competitors
      .filter((c) => c.name.trim() || c.url.trim() || c.githubRepo.trim())
      .map((c) => ({
        name: c.name.trim() || c.githubRepo.trim() || c.url.trim(),
        ...(c.url.trim() ? { url: c.url.trim() } : {}),
        ...(c.githubRepo.trim() ? { githubRepo: c.githubRepo.trim() } : {}),
        trackGraveyard: c.trackGraveyard,
      }));

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/scans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(trimmedUrl ? { url: trimmedUrl } : {}),
          ...(trimmedDesc ? { description: trimmedDesc } : {}),
          ...(cleanedCompetitors.length > 0 ? { competitors: cleanedCompetitors } : {}),
          ...(turnstileToken ? { turnstileToken } : {}),
          forceFresh,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        scanId?: string;
        cached?: boolean;
        requiresAuth?: boolean;
        requiresUpgrade?: boolean;
        error?: string;
        issues?: Array<{ path: string; message: string }>;
      };

      if (!response.ok || !payload.scanId) {
        if (payload.requiresAuth) setGateAction("auth");
        else if (payload.requiresUpgrade) setGateAction("upgrade");
        const issueMsg = payload.issues?.map((i) => i.message).join("; ");
        throw new Error(issueMsg || payload.error || `Request failed (HTTP ${response.status})`);
      }

      if (payload.cached) {
        router.push(`/app/search/${payload.scanId}?cached=1`);
      } else {
        router.push(`/app/search/${payload.scanId}/problems${forceFresh ? "?fresh=1" : ""}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to start scan");
      setChallenge((current) => current + 1);
      setTurnstileToken(null);
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Crisp 3-Step Onboarding Strip */}
      <ol aria-label="Demand scan onboarding steps" className="grid gap-2.5 sm:grid-cols-3">
        <li className="border-primary/40 bg-primary/[0.03] flex items-start gap-2.5 rounded-xl border p-3">
          <span className="bg-primary text-primary-foreground mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold">
            1
          </span>
          <div className="min-w-0">
            <div className="text-xs font-semibold">1. Paste URL</div>
            <p className="text-muted-foreground text-[11px] leading-snug">
              Homepage URL or plain description
            </p>
          </div>
        </li>
        <li className="bg-card flex items-start gap-2.5 rounded-xl border p-3">
          <span className="bg-secondary text-muted-foreground mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold">
            2
          </span>
          <div className="min-w-0">
            <div className="text-xs font-semibold">2. Review ICP &amp; Problems</div>
            <p className="text-muted-foreground text-[11px] leading-snug">
              Edit 5 buyer problem statements
            </p>
          </div>
        </li>
        <li className="bg-card flex items-start gap-2.5 rounded-xl border p-3">
          <span className="bg-secondary text-muted-foreground mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold">
            3
          </span>
          <div className="min-w-0">
            <div className="text-xs font-semibold">3. Get Verdict + Outreach Drafts</div>
            <p className="text-muted-foreground text-[11px] leading-snug">
              Go/Maybe/Rethink + verbatim quotes
            </p>
          </div>
        </li>
      </ol>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-2">
          <Badge variant="secondary">Step 1 of 3 · Ingest &amp; ICP Extraction</Badge>
          <h1 className="text-3xl font-bold tracking-tight">Verify commercial demand</h1>
          <p className="text-muted-foreground text-sm">
            Paste your product URL or describe what you are building. We will infer your ICP and
            generate editable buyer problem statements before scanning public venues.
          </p>
        </div>
        <Button asChild variant="ghost" size="sm" className="shrink-0">
          <Link href="/demo">
            <PlayCircle className="size-3.5" />
            See sample scan first
          </Link>
        </Button>
      </div>

      {fromWhatWorked ? (
        <div className="flex items-start gap-2.5 rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm text-emerald-950">
          <Sparkles className="mt-0.5 size-4 shrink-0" />
          <div>
            <p className="font-semibold">
              Pre-filled from what worked in your Conversation Tracker
            </p>
            <p className="text-xs opacity-90">
              Winning problem statements and buyer search phrases from your replied, call-booked,
              and paid conversations are loaded below.
            </p>
          </div>
        </div>
      ) : null}

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Globe className="size-4" />
              Product URL or Description
            </CardTitle>
            <CardDescription>
              Static and SPA homepages supported via SSRF-safe reader with automatic fallback.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="product-url" className="text-sm font-medium">
                Product URL
              </label>
              <input
                id="product-url"
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://yourproduct.com"
                className="border-input bg-background focus:ring-ring w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2"
              />
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="text-muted-foreground text-xs">Try a sample:</span>
                {SAMPLE_URLS.map((sample) => (
                  <button
                    key={sample.url}
                    type="button"
                    onClick={() => applySample(sample)}
                    className="bg-secondary hover:bg-secondary/80 text-secondary-foreground rounded-full px-2.5 py-1 text-xs font-medium transition"
                  >
                    {sample.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <label
                htmlFor="product-description"
                className="flex items-center gap-1.5 text-sm font-medium"
              >
                <FileText className="size-3.5" />
                Product Description (optional if URL is set)
              </label>
              <textarea
                id="product-description"
                rows={5}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe who your product helps, the painful workflow it replaces, and why teams pay for a fix..."
                className="border-input bg-background focus:ring-ring w-full rounded-lg border px-3 py-2 text-sm outline-none focus:ring-2"
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <CardTitle className="text-base">
                Optional Competitors &amp; GitHub Repos (up to 5)
              </CardTitle>
              <CardDescription>
                Add competitor repos (owner/repo) to scan abandoned open/wontfix/enterprise-only
                issues active in the last 90 days.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-fit shrink-0"
              onClick={addCompetitor}
              disabled={competitors.length >= 5}
            >
              <Plus className="size-4" />
              Add Competitor
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {competitors.length === 0 ? (
              <p className="text-muted-foreground text-xs">
                No competitors added yet. You can skip this or add up to 5 incumbents.
              </p>
            ) : (
              competitors.map((comp, idx) => (
                <div
                  key={idx}
                  className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_1fr_1fr_auto]"
                >
                  <input
                    type="text"
                    placeholder="Competitor name"
                    value={comp.name}
                    onChange={(e) => updateCompetitor(idx, { name: e.target.value })}
                    className="border-input bg-background rounded-md border px-2.5 py-1.5 text-xs outline-none"
                  />
                  <input
                    type="url"
                    placeholder="https://competitor.com (optional)"
                    value={comp.url}
                    onChange={(e) => updateCompetitor(idx, { url: e.target.value })}
                    className="border-input bg-background rounded-md border px-2.5 py-1.5 text-xs outline-none"
                  />
                  <input
                    type="text"
                    placeholder="owner/repo (optional)"
                    value={comp.githubRepo}
                    onChange={(e) => updateCompetitor(idx, { githubRepo: e.target.value })}
                    className="border-input bg-background rounded-md border px-2.5 py-1.5 text-xs outline-none"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => removeCompetitor(idx)}
                    aria-label="Remove competitor"
                  >
                    <Trash2 className="size-4" />
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border px-4 py-3 text-xs">
          <input
            type="checkbox"
            checked={forceFresh}
            onChange={(e) => setForceFresh(e.target.checked)}
            className="size-4"
          />
          <div>
            <span className="font-medium">
              Force fresh scan (bypass 24-hour canonical URL cache)
            </span>
            <p className="text-muted-foreground">
              By default, repeated checks of the same URL within 24 hours return cached results
              instantly without consuming credits.
            </p>
          </div>
        </label>

        <TurnstileWidget key={challenge} onToken={handleTurnstileToken} />

        {error ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <span>{error}</span>
            {gateAction === "auth" ? (
              <Button asChild size="sm" variant="outline">
                <a href="/auth/login?next=/app/new">Sign In &amp; Claim Workspace</a>
              </Button>
            ) : gateAction === "upgrade" ? (
              <Button asChild size="sm" variant="outline">
                <a href="/pricing">View Plans &amp; Credits</a>
              </Button>
            ) : null}
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-3">
          <Button type="submit" size="lg" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                Extracting ICP &amp; Problems…
              </>
            ) : (
              <>
                Extract ICP &amp; Problem Statements
                <ArrowRight className="size-4" />
              </>
            )}
          </Button>
        </div>
      </form>
    </div>
  );
}

export default function NewScanPage() {
  return (
    <Suspense
      fallback={
        <div className="text-muted-foreground flex items-center justify-center gap-2 py-24 text-sm">
          <Loader2 className="size-4 animate-spin" />
          Loading scan form…
        </div>
      }
    >
      <NewScanForm />
    </Suspense>
  );
}
