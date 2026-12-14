import Link from "next/link";
import { ArrowRight, ShieldCheck, Radar, Scale, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const HIGHLIGHTS = [
  {
    icon: Radar,
    title: "4 Public Non-Social Connectors",
    description:
      "Exa Search (+ Tavily fallback), Hacker News Algolia, GitHub GraphQL (with Competitor Issue Graveyard), and Stack Exchange v2.3.",
  },
  {
    icon: ShieldCheck,
    title: "Verbatim Quote Lock & Zero PII",
    description:
      "7-stage zero-cost pre-filter, semantic cosine deduplication, PII redaction, and normalized substring verification on every quote.",
  },
  {
    icon: Scale,
    title: "Budget-Proof 2x2 Matrix & Verdict",
    description:
      "Deterministic TypeScript Lead Rank (0-100) and Go / Hobby-Risk / Maybe / Rethink / Partial Scan math separating Funded Pain from Hobby Traps.",
  },
  {
    icon: Sparkles,
    title: "Progressive Batch-1 Streaming",
    description:
      "Inngest durable workflow streams first verified proof cards via Supabase Realtime in ~12-15s with clean CSV and Markdown exports.",
  },
] as const;

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center gap-10 px-6 py-16">
      <div className="space-y-5">
        <Badge variant="secondary">Commercial Demand &amp; Buyer-Intent Engine</Badge>
        <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">Proof of Pain</h1>
        <p className="text-muted-foreground max-w-2xl text-lg">
          Verify commercial demand before you build. Scan public non-social buyer venues from the
          last 90 days, verify every quote verbatim, score both Pain and Budget Proof, and get a
          deterministic Go / Maybe / Rethink verdict.
        </p>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Button asChild size="lg">
            <Link href="/app/new">
              Start a Demand Scan
              <ArrowRight className="size-4" />
            </Link>
          </Button>
          <span className="text-muted-foreground text-xs">
            No social scraping · Zero PII persisted · Verbatim quotes only
          </span>
        </div>
      </div>

      <section className="grid gap-4 sm:grid-cols-2">
        {HIGHLIGHTS.map(({ icon: Icon, title, description }) => (
          <Card key={title}>
            <CardHeader>
              <div className="bg-secondary mb-2 flex size-9 items-center justify-center rounded-lg">
                <Icon className="text-foreground size-5" />
              </div>
              <CardTitle>{title}</CardTitle>
              <CardDescription>{description}</CardDescription>
            </CardHeader>
            <CardContent />
          </Card>
        ))}
      </section>
    </main>
  );
}
