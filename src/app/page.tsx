import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  FileCheck2,
  PlayCircle,
  Quote,
  Radar,
  Scale,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { DemandDetectiveMascot } from "@/components/DemandDetectiveMascot";
import { FlagshipDossiersSection } from "@/components/FlagshipDossiersSection";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const DIFFERENTIATORS = [
  {
    icon: Scale,
    iconWrap: "bg-indigo-100 text-indigo-700",
    borderAccent: "border-t-2 border-t-indigo-500",
    title: "Deterministic Go / Maybe / Rethink Verdicts",
    description:
      "Never trust LLM opinions. Lead Rank (0–100) and verdicts are computed strictly in TypeScript with automatic Source-Health protection so degraded APIs never trigger a false Rethink.",
  },
  {
    icon: Quote,
    iconWrap: "bg-emerald-100 text-emerald-700",
    borderAccent: "border-t-2 border-t-emerald-500",
    title: "Verbatim Quote Lock & Zero PII",
    description:
      "Every buyer quote must pass a normalized substring check against raw fetched source text from public non-social venues (HN, GitHub, Stack Exchange, curated forums) with PII scrubbed before storage.",
  },
  {
    icon: Radar,
    iconWrap: "bg-amber-100 text-amber-700",
    borderAccent: "border-t-2 border-t-amber-500",
    title: "Budget-Proof 2x2 Matrix",
    description:
      "Separates Funded Pain (active incumbent spend, costly internal workarounds, hard deadlines) from Hobby Traps so you never waste 6 months building for zero-budget niches.",
  },
  {
    icon: Sparkles,
    iconWrap: "bg-violet-100 text-violet-700",
    borderAccent: "border-t-2 border-t-violet-500",
    title: "Homepage Copy Audit & Competitor Graveyard",
    description:
      "Diffs your live homepage against verbatim buyer language for quote-cited hero rewrites, while surfacing abandoned wontfix/enterprise-only competitor GitHub issues.",
  },
] as const;

const WORKFLOW_STEPS = [
  {
    step: "01",
    pillClass: "bg-indigo-100 text-indigo-700",
    title: "Paste a URL or Description",
    description:
      "Our SSRF-safe reader extracts your homepage, infers your ICP, and generates 5 editable buyer problem statements plus optional competitor repos.",
  },
  {
    step: "02",
    pillClass: "bg-teal-100 text-teal-800",
    title: "Verify 90-Day Commercial Demand",
    description:
      "Parallel fault-tolerant connectors scan non-social venues, dedupe semantically, lock every quote verbatim, and stream results in ~12 seconds.",
  },
  {
    step: "03",
    pillClass: "bg-violet-100 text-violet-700",
    title: "Fix Positioning, Draft & Share Dossier",
    description:
      "Ship quote-cited homepage rewrites, send spam-safe Two-Mode outreach drafts, track conversations to paid revenue, and export a timestamped PDF/web Validation Dossier.",
  },
] as const;

export default function HomePage() {
  return (
    <div className="min-h-screen">
      {/* Top Marketing Navigation */}
      <header className="bg-card/85 sticky top-0 z-20 border-b border-indigo-100/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2 font-semibold tracking-tight whitespace-nowrap"
          >
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 via-violet-600 to-teal-500 text-xs font-extrabold text-white shadow-xs">
              PP
            </span>
            <span>Proof of Pain</span>
          </Link>

          <nav className="flex shrink-0 items-center gap-3 sm:gap-4" aria-label="Main navigation">
            <Link
              href="/demo"
              className="text-muted-foreground text-xs font-medium whitespace-nowrap transition hover:text-indigo-700"
            >
              <span className="sm:hidden">Demo</span>
              <span className="hidden sm:inline">Interactive Demo</span>
            </Link>
            <Link
              href="/pricing"
              className="text-muted-foreground text-xs font-medium whitespace-nowrap transition hover:text-indigo-700"
            >
              Pricing
            </Link>
            <Link
              href="/auth/login"
              className="text-muted-foreground hidden text-xs font-medium whitespace-nowrap transition hover:text-indigo-700 sm:inline"
            >
              Sign In
            </Link>
            <Button asChild size="sm" className="whitespace-nowrap">
              <Link href="/app/new">
                <span className="sm:hidden">Free Check</span>
                <span className="hidden sm:inline">Run Free Check</span>
                <ArrowRight className="size-3.5" />
              </Link>
            </Button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-20 px-4 py-12 sm:px-6 sm:py-16">
        {/* Hero */}
        <section className="animate-fade-up relative overflow-hidden rounded-3xl border border-indigo-100/90 bg-gradient-to-br from-indigo-50/75 via-white to-teal-50/75 p-6 shadow-xs sm:p-10">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-violet-200/35 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-24 size-72 rounded-full bg-teal-200/35 blur-3xl"
          />

          <div className="relative grid items-center gap-10 lg:grid-cols-[1.15fr_0.85fr]">
            <div className="space-y-6">
              <Badge
                variant="secondary"
                className="border-indigo-200/80 bg-indigo-100/80 text-indigo-800"
              >
                <Sparkles className="mr-1 size-3" />
                Commercial Demand &amp; Buyer-Intent Engine
              </Badge>
              <h1 className="text-4xl font-extrabold tracking-tight text-slate-950 sm:text-5xl lg:text-6xl">
                Know who has{" "}
                <span className="bg-gradient-to-r from-indigo-600 via-violet-600 to-teal-600 bg-clip-text text-transparent">
                  budget for the pain
                </span>{" "}
                before you build.
              </h1>
              <p className="text-muted-foreground max-w-2xl text-base leading-relaxed sm:text-lg">
                Generic AI scrapers dump unverified social venting. Proof of Pain scans strictly
                public, non-social buyer venues from the last 90 days, locks every quote verbatim,
                scores commercial budget proof, audits your homepage copy, and outputs a
                deterministic <strong className="text-foreground">Go / Maybe / Rethink</strong>{" "}
                verdict.
              </p>
              <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:flex-wrap sm:items-center">
                <Button asChild size="lg" className="w-full sm:w-auto">
                  <Link href="/app/new">
                    Run 1 Free Demand Check
                    <ArrowRight className="size-4" />
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="outline"
                  size="lg"
                  className="w-full bg-white/90 sm:w-auto"
                >
                  <Link href="/demo">
                    <PlayCircle className="size-4 text-indigo-600" />
                    Explore Interactive Demo
                  </Link>
                </Button>
              </div>
              <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                <span className="inline-flex items-center gap-1 font-medium text-emerald-800">
                  <ShieldCheck className="size-3.5 shrink-0 text-emerald-600" />
                  No Reddit / X / LinkedIn scraping
                </span>
                <span className="hidden sm:inline">·</span>
                <span>Zero private PII persisted</span>
                <span className="hidden sm:inline">·</span>
                <span>No sign-up needed for your first check</span>
              </div>
            </div>

            {/* Mascot + Deterministic Verdict Preview Card */}
            <div className="space-y-3">
              <div className="flex justify-center lg:justify-start">
                <DemandDetectiveMascot
                  mood="searching"
                  size="md"
                  speech="I inspect 90-day public threads to separate funded buyers from hobby traps."
                />
              </div>

              <Card className="card-interactive border-emerald-200/90 bg-white/95 shadow-md">
                <CardHeader className="space-y-2 pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Badge className="bg-emerald-600 text-white hover:bg-emerald-600">
                      <CheckCircle2 className="mr-1 size-3.5" />
                      VERDICT: GO
                    </Badge>
                    <span className="text-muted-foreground text-xs">
                      Offline example · Not live demand
                    </span>
                  </div>
                  <CardTitle className="text-xl">20 Strong Matches · 17 Budget Proofs</CardTitle>
                  <CardDescription className="text-xs">
                    Sample AuditPulse SOC 2 scan across HN, GitHub, Stack Exchange &amp; Exa
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/70 p-3">
                      <div className="font-medium text-emerald-800">Funded Pain</div>
                      <div className="text-xl font-bold text-emerald-700 tabular-nums">17</div>
                      <div className="text-muted-foreground text-[11px]">
                        Active spend / workaround
                      </div>
                    </div>
                    <div className="rounded-lg border border-amber-200/80 bg-amber-50/70 p-3">
                      <div className="font-medium text-amber-800">Hobby Traps</div>
                      <div className="text-xl font-bold text-amber-700 tabular-nums">3</div>
                      <div className="text-muted-foreground text-[11px]">
                        High venting, $0 budget
                      </div>
                    </div>
                  </div>
                  <blockquote className="rounded-lg border-l-2 border-indigo-500 bg-indigo-50/40 p-3 leading-relaxed">
                    &ldquo;We are paying $18,000 a year for Vanta and still spent 40 engineering
                    hours last week taking manual AWS IAM screenshots...&rdquo;
                    <div className="text-muted-foreground mt-1.5 text-[11px]">
                      Sample quote · Hacker News · Pain 5/5 · Active Spend
                    </div>
                  </blockquote>
                  <Button asChild variant="outline" size="sm" className="w-full">
                    <Link href="/demo">
                      Inspect full interactive demo
                      <ArrowRight className="size-3.5" />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            </div>
          </div>
        </section>

        {/* Core Differentiators */}
        <section className="space-y-6">
          <div className="space-y-2">
            <Badge variant="outline" className="border-indigo-200 text-indigo-700">
              Built for B2B SaaS, DevTools &amp; AI Founders
            </Badge>
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Commercial demand proof you can put in a pitch deck
            </h2>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {DIFFERENTIATORS.map(({ icon: Icon, iconWrap, borderAccent, title, description }) => (
              <Card key={title} className={`card-interactive bg-white/95 ${borderAccent}`}>
                <CardHeader>
                  <div
                    className={`mb-2 flex size-10 items-center justify-center rounded-xl ${iconWrap}`}
                  >
                    <Icon className="size-5" />
                  </div>
                  <CardTitle className="text-base">{title}</CardTitle>
                  <CardDescription className="text-xs leading-relaxed">
                    {description}
                  </CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        </section>

        {/* 3-Step Workflow */}
        <section className="space-y-6">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
            From URL to verified Validation Dossier in under 30 seconds
          </h2>
          <div className="grid gap-4 md:grid-cols-3">
            {WORKFLOW_STEPS.map((item) => (
              <Card key={item.step} className="card-interactive bg-white/95">
                <CardHeader className="space-y-2.5">
                  <span
                    className={`w-fit rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold ${item.pillClass}`}
                  >
                    STEP {item.step}
                  </span>
                  <CardTitle className="text-base">{item.title}</CardTitle>
                  <CardDescription className="text-xs leading-relaxed">
                    {item.description}
                  </CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        </section>

        {/* Example dossiers */}
        <FlagshipDossiersSection />

        {/* Bottom CTA */}
        <section className="relative overflow-hidden rounded-2xl border border-indigo-200/80 bg-gradient-to-r from-indigo-600 via-violet-600 to-teal-600 p-8 text-white shadow-md">
          <div className="relative flex flex-wrap items-center justify-between gap-6">
            <div className="max-w-xl space-y-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold backdrop-blur-xs">
                <FileCheck2 className="size-3.5" />
                Start free · Upgrade only when you want full dossiers &amp; weekly radar
              </div>
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                Run your first demand check right now
              </h2>
              <p className="text-sm text-indigo-50">
                1 free Turnstile-protected check included. Claim your workspace anytime with Magic
                Link or Google OAuth without losing your scan history.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Button
                asChild
                size="lg"
                variant="secondary"
                className="bg-white font-semibold text-indigo-700 hover:bg-indigo-50"
              >
                <Link href="/app/new">
                  Start Free Scan
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="lg"
                className="border-white/40 bg-white/10 text-white hover:bg-white/20 hover:text-white"
              >
                <Link href="/pricing">See All 4 Plans</Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="text-muted-foreground border-t border-indigo-100/80 bg-white/60">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-8 text-xs sm:px-6">
          <span>Proof of Pain · Commercial Demand &amp; Buyer-Intent Engine</span>
          <div className="flex items-center gap-5">
            <Link href="/demo" className="hover:text-foreground">
              Demo
            </Link>
            <Link href="/pricing" className="hover:text-foreground">
              Pricing
            </Link>
            <Link href="/privacy" className="hover:text-foreground">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-foreground">
              Terms of Service
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
