import Link from "next/link";
import { ArrowRight, CheckCircle2, DollarSign, Download, FileCheck2, Quote } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { listFlagshipDossierSummaries } from "@/lib/demo/flagshipDossiers";

export function FlagshipDossiersSection({ compact = false }: { compact?: boolean }) {
  const summaries = listFlagshipDossierSummaries();

  return (
    <section className="space-y-6" aria-labelledby="live-proof-dossiers-heading">
      <div className="max-w-2xl space-y-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
          <FileCheck2 className="size-4" />
          Live Proof Dossiers · Public Non-Social Evidence
        </div>
        <h2
          id="live-proof-dossiers-heading"
          className={
            compact
              ? "text-xl font-bold tracking-tight sm:text-2xl"
              : "text-2xl font-bold tracking-tight sm:text-3xl"
          }
        >
          Inspect 3 live flagship Validation Dossiers
        </h2>
        <p className="text-muted-foreground text-sm">
          Every dossier is built from deterministic verdict math, verbatim quote verification, and
          zero-PII public buyer threads—complete with dynamic OG cards and downloadable PDF reports.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {summaries.map((item) => (
          <Card key={item.slug} className="flex flex-col justify-between">
            <CardHeader className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Badge variant="outline" className="text-[11px]">
                  {item.category}
                </Badge>
                <Badge className="gap-1 bg-emerald-600 text-white hover:bg-emerald-600">
                  <CheckCircle2 className="size-3" />
                  Go
                </Badge>
              </div>
              <CardTitle className="text-base">{item.productName}</CardTitle>
              <CardDescription className="text-xs leading-relaxed">{item.tagline}</CardDescription>
            </CardHeader>

            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-secondary/60 rounded-md p-2.5">
                  <div className="text-muted-foreground text-[11px]">Strong Proofs</div>
                  <div className="text-base font-bold tabular-nums">{item.strongCount}</div>
                </div>
                <div className="bg-secondary/60 rounded-md p-2.5">
                  <div className="text-muted-foreground inline-flex items-center gap-1 text-[11px]">
                    <DollarSign className="size-3" />
                    Budget Proof
                  </div>
                  <div className="text-base font-bold tabular-nums">{item.fundedCount}</div>
                </div>
              </div>

              <blockquote className="border-primary/40 text-muted-foreground border-l-2 pl-2.5 text-xs italic">
                <Quote className="mb-1 inline size-3 align-text-top opacity-60" /> &ldquo;
                {item.topQuote.slice(0, 130)}
                {item.topQuote.length > 130 ? "…" : ""}&rdquo;
              </blockquote>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button asChild size="sm" className="flex-1">
                  <Link href={`/dossier/${item.slug}`}>
                    Open Dossier
                    <ArrowRight className="size-3.5" />
                  </Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <a href={`/api/dossiers/${item.slug}/pdf`}>
                    <Download className="size-3.5" />
                    PDF
                  </a>
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </section>
  );
}
