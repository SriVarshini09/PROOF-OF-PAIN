import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, eq, isNull } from "drizzle-orm";
import {
  AlertTriangle,
  CheckCircle2,
  DollarSign,
  Download,
  ExternalLink,
  Eye,
  Quote,
  ShieldCheck,
  TrendingUp,
} from "lucide-react";
import { getDb, workspaces } from "@/db";
import {
  ACCESS_TOKEN_COOKIE,
  VISITOR_COOKIE_NAME,
  createSupabaseServerAuthClient,
  hashVisitorToken,
} from "@/lib/auth";
import { SourceHealthBar } from "@/components/SourceHealthBar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { loadDossierBySlug } from "@/lib/dossiers";
import { getEnv } from "@/lib/env";
import { QUADRANT_META, classifyBudgetProofQuadrant } from "@/lib/scoring/matrix";
import type { VerdictCode } from "@/lib/scoring/verdict";

export const dynamic = "force-dynamic";

const SOURCE_DISPLAY_LABELS: Record<string, string> = {
  hacker_news: "Hacker News",
  github: "GitHub",
  stack_exchange: "Stack Exchange",
  exa: "Exa Search",
  fallback: "Public Web",
};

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
      summary: "Moderate signal (5–19 strong matches) across public non-social venues.",
    },
    rethink: {
      label: "Rethink",
      bannerClass: "border-red-300 bg-red-50 text-red-950",
      summary: "Fewer than 5 strong matches across healthy public non-social venues in 90 days.",
    },
    partial_scan: {
      label: "Partial Scan",
      bannerClass: "border-amber-300 bg-amber-50 text-amber-950",
      summary: "One or more core sources were degraded during this scan.",
    },
  };

async function resolveViewerWorkspaceId(): Promise<string | null> {
  try {
    const cookieStore = await cookies();
    const db = getDb();

    const accessToken = cookieStore.get(ACCESS_TOKEN_COOKIE)?.value;
    if (accessToken) {
      const client = createSupabaseServerAuthClient();
      if (client) {
        const { data } = await client.auth.getUser(accessToken);
        if (data.user) {
          const [ws] = await db
            .select({ id: workspaces.id })
            .from(workspaces)
            .where(eq(workspaces.ownerUserId, data.user.id))
            .limit(1);
          if (ws) return ws.id;
        }
      }
    }

    const visitorToken = cookieStore.get(VISITOR_COOKIE_NAME)?.value;
    if (visitorToken) {
      const [ws] = await db
        .select({ id: workspaces.id })
        .from(workspaces)
        .where(
          and(
            eq(workspaces.visitorTokenHash, hashVisitorToken(visitorToken)),
            isNull(workspaces.ownerUserId)
          )
        )
        .limit(1);
      if (ws) return ws.id;
    }
  } catch {
    return null;
  }

  return null;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const appUrl = getEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  const ogImageUrl = `${appUrl}/api/og/dossier/${encodeURIComponent(slug)}`;

  try {
    let db = null;
    try {
      db = getDb();
    } catch {
      db = null;
    }
    const loaded = await loadDossierBySlug(db, slug, { incrementViews: false });
    if (loaded.status === "ok") {
      const { product, scan, whiteLabel } = loaded.data;
      const verdictText = scan.verdict
        ? (VERDICT_STYLES[scan.verdict]?.label ?? scan.verdict)
        : "Verified";
      const title = loaded.data.isExample
        ? `Example dossier — ${product.name}`
        : whiteLabel
          ? `${product.name} — Validation Dossier (${verdictText})`
          : `${product.name} — ${verdictText}: ${scan.fundedCount} Funded Pain Proofs | Proof of Pain`;
      const description = loaded.data.isExample
        ? "Offline example with illustrative quotes and metrics, not verified buyer demand."
        : `Timestamped 90-day commercial demand dossier for ${product.name}: ${scan.strongCount} strong matches and ${scan.fundedCount} budget-proven buyer quotes from public non-social venues.`;

      return {
        title,
        description,
        openGraph: {
          title,
          description,
          type: "article",
          images: [{ url: ogImageUrl, width: 1200, height: 630, alt: title }],
        },
        twitter: {
          card: "summary_large_image",
          title,
          description,
          images: [ogImageUrl],
        },
      };
    }
  } catch {
    // Fall back to default metadata
  }

  return {
    title: "Validation Dossier",
    description:
      "Verifiable commercial demand dossier with verbatim buyer quotes and deterministic verdict.",
    openGraph: {
      title: "Validation Dossier | Proof of Pain",
      description:
        "Verifiable commercial demand dossier with verbatim buyer quotes and deterministic verdict.",
      images: [{ url: ogImageUrl, width: 1200, height: 630 }],
    },
    twitter: {
      card: "summary_large_image",
      title: "Validation Dossier | Proof of Pain",
      description:
        "Verifiable commercial demand dossier with verbatim buyer quotes and deterministic verdict.",
      images: [ogImageUrl],
    },
  };
}

export default async function PublicDossierPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const viewerWorkspaceId = await resolveViewerWorkspaceId();

  let db = null;
  try {
    db = getDb();
  } catch {
    db = null;
  }
  const loaded = await loadDossierBySlug(db, slug, {
    viewerWorkspaceId,
    incrementViews: true,
  });

  if (loaded.status !== "ok") {
    notFound();
  }

  const {
    isExample,
    dossier,
    scan,
    product,
    evidence,
    painClusters,
    matrix,
    trackerStats,
    whiteLabel,
  } = loaded.data;
  const verdictStyle = scan.verdict ? VERDICT_STYLES[scan.verdict] : VERDICT_STYLES.maybe;
  const timestamp =
    (scan.completedAt ?? dossier.createdAt).toISOString().slice(0, 16).replace("T", " ") + " UTC";

  return (
    <div className="min-h-screen">
      <header className="bg-card/85 sticky top-0 z-20 border-b backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-2 px-4 sm:px-6">
          {whiteLabel ? (
            <div className="flex min-w-0 items-center gap-2 font-semibold tracking-tight whitespace-nowrap">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 via-violet-600 to-teal-500 text-xs font-extrabold text-white shadow-xs">
                VD
              </span>
              <span className="truncate">Validation Dossier</span>
            </div>
          ) : (
            <Link
              href="/"
              className="flex min-w-0 items-center gap-2 font-semibold tracking-tight whitespace-nowrap"
            >
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 via-violet-600 to-teal-500 text-xs font-extrabold text-white shadow-xs">
                PP
              </span>
              <span>Proof of Pain</span>
              <span className="text-muted-foreground hidden font-normal sm:inline">
                · Validation Dossier
              </span>
            </Link>
          )}

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            <Button asChild variant="outline" size="sm" className="whitespace-nowrap">
              <a href={`/api/dossiers/${encodeURIComponent(dossier.slug)}/pdf`}>
                <Download className="size-3.5" />
                <span className="hidden sm:inline">Download </span>PDF
              </a>
            </Button>
            {!whiteLabel ? (
              <Button asChild size="sm" className="whitespace-nowrap">
                <Link href="/app/new">
                  <span className="sm:hidden">Run Check</span>
                  <span className="hidden sm:inline">Run Your Own Check</span>
                </Link>
              </Button>
            ) : null}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6">
        {/* Artifact Header */}
        <section className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {isExample ? (
              <Badge variant="secondary">Offline example</Badge>
            ) : (
              <>
                <Badge variant="secondary">Timestamped Proof Artifact</Badge>
                {!dossier.isPublic ? (
                  <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-900">
                    Private Preview (Owner Only)
                  </Badge>
                ) : null}
                <span className="text-muted-foreground inline-flex items-center gap-1 text-xs">
                  <Eye className="size-3.5" />
                  {dossier.viewsCount} views
                </span>
                <span className="text-muted-foreground text-xs">· Verified {timestamp}</span>
              </>
            )}
          </div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{product.name}</h1>
          <p className="text-muted-foreground text-sm">{product.canonicalUrl}</p>
        </section>

        {/* Deterministic Verdict Banner */}
        <section className={`rounded-xl border p-5 ${verdictStyle.bannerClass}`}>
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
              <p className="text-sm opacity-90">
                {isExample
                  ? "These sample quotes and metrics illustrate the verdict rules, not live or verified buyer demand."
                  : verdictStyle.summary}
              </p>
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
              <div>
                <div className="text-xs opacity-75">
                  {isExample ? "Examples" : "Verified Proofs"}
                </div>
                <div className="text-2xl font-bold tabular-nums">{evidence.length}</div>
              </div>
            </div>
          </div>
        </section>

        {/* Source-Health Audit */}
        <SourceHealthBar sourceHealth={scan.sourceHealthJson ?? {}} isRunning={false} />

        {/* Budget-Proof 2x2 Matrix */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Budget-Proof 2x2 Matrix</CardTitle>
            <CardDescription>
              Separates Funded Pain (active spend or costly workaround) from Hobby Traps.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {(["funded_pain", "hobby_trap", "quiet_budget", "low_signal"] as const).map(
              (quadrant) => {
                const meta = QUADRANT_META[quadrant];
                return (
                  <div key={quadrant} className="rounded-lg border p-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold">{meta.label}</span>
                      <span className="text-xl font-bold tabular-nums">{matrix[quadrant]}</span>
                    </div>
                    <p className="text-muted-foreground mt-1 text-xs">{meta.description}</p>
                  </div>
                );
              }
            )}
          </CardContent>
        </Card>

        {/* Optional Anonymized Outreach Conversion Stats */}
        {trackerStats ? (
          <Card className="border-emerald-200 bg-emerald-50/40">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <TrendingUp className="size-4 text-emerald-700" />
                Live Anonymized Outreach Conversion Stats
              </CardTitle>
              <CardDescription>
                Aggregated from the founder&apos;s Conversation Tracker with zero personal data.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <div className="bg-background rounded-lg border p-3">
                <div className="text-muted-foreground text-xs">Sent</div>
                <div className="text-xl font-bold tabular-nums">{trackerStats.sent}</div>
              </div>
              <div className="bg-background rounded-lg border p-3">
                <div className="text-muted-foreground text-xs">Replied</div>
                <div className="text-xl font-bold tabular-nums">{trackerStats.replied}</div>
              </div>
              <div className="bg-background rounded-lg border p-3">
                <div className="text-muted-foreground text-xs">Calls Booked</div>
                <div className="text-xl font-bold tabular-nums">{trackerStats.callBooked}</div>
              </div>
              <div className="bg-background rounded-lg border p-3">
                <div className="text-muted-foreground text-xs">Paid</div>
                <div className="text-xl font-bold tabular-nums">{trackerStats.paid}</div>
              </div>
              <div className="bg-background rounded-lg border p-3">
                <div className="text-muted-foreground text-xs">Reply Rate</div>
                <div className="text-xl font-bold tabular-nums">{trackerStats.replyRatePct}%</div>
              </div>
            </CardContent>
          </Card>
        ) : null}

        {/* Pain Theme Clusters */}
        {painClusters.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Pain Theme Clusters</CardTitle>
              <CardDescription>
                Semantically clustered buyer complaints with deterministic funded-pain ratios.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 md:grid-cols-2">
              {painClusters.map((cluster) => (
                <div key={cluster.id} className="rounded-lg border p-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold">{cluster.label}</h3>
                    <Badge variant="secondary">
                      {Math.round((cluster.fundedRatio ?? 0) * 100)}% funded
                    </Badge>
                  </div>
                  <p className="text-muted-foreground mt-1.5 text-xs">{cluster.summary}</p>
                  <p className="text-muted-foreground mt-2 text-[11px]">
                    {cluster.evidenceIdsJson.length} {isExample ? "examples" : "verified proofs"}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>
        ) : null}

        {/* Verified Verbatim Quotes */}
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">
              {isExample ? "Illustrative Quotes" : "Verified Verbatim Buyer Quotes"} (
              {evidence.length})
            </h2>
            <span className="text-muted-foreground inline-flex items-center gap-1 text-xs">
              <ShieldCheck className="size-3.5 shrink-0" />
              {isExample
                ? "Simulated quotes, not sourced testimonials"
                : "Every quote passed normalized substring verification"}
            </span>
          </div>

          <div className="space-y-3">
            {evidence.map((item) => {
              const quadrant = classifyBudgetProofQuadrant({
                painScore: item.painScore,
                budgetTier: item.budgetTier,
              });
              const dateStr =
                item.publishedAt instanceof Date
                  ? item.publishedAt.toISOString().slice(0, 10)
                  : String(item.publishedAt).slice(0, 10);

              return (
                <Card key={item.id}>
                  <CardContent className="space-y-3 pt-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="secondary">Rank {item.leadRank}</Badge>
                        <Badge variant="outline">Pain {item.painScore}/5</Badge>
                        <Badge variant="outline">{QUADRANT_META[quadrant].label}</Badge>
                        <Badge variant="outline">
                          {SOURCE_DISPLAY_LABELS[item.source] ?? item.source.replace(/_/g, " ")}
                        </Badge>
                        <span className="text-muted-foreground text-xs">{dateStr}</span>
                      </div>
                      {isExample ? (
                        <Badge variant="outline">Sample quote</Badge>
                      ) : (
                        <a
                          href={item.canonicalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary inline-flex items-center gap-1 text-xs font-medium hover:underline"
                        >
                          Verify source
                          <ExternalLink className="size-3.5" />
                        </a>
                      )}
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
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </section>

        <footer className="text-muted-foreground border-t pt-6 text-xs">
          Public non-social venues only (no Reddit, X/Twitter, or LinkedIn scraping) · Zero private
          PII persisted · Deterministic TypeScript verdict engine.
        </footer>
      </main>
    </div>
  );
}
