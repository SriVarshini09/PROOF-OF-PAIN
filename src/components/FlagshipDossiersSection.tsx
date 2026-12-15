import Link from "next/link";
import { ArrowRight, CheckCircle2, DollarSign, Download, FileCheck2, Quote } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { listFlagshipDossierSummaries } from "@/lib/demo/flagshipDossiers";

export function FlagshipDossiersSection({ compact = false }: { compact?: boolean }) {
  const summaries = listFlagshipDossierSummaries();

  return (
    <section className="space-y-6" aria-labelledby="example-dossiers-heading">
      <div className="max-w-2xl space-y-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
          <FileCheck2 className="size-4" />
          Offline examples
        </div>
        <h2
          id="example-dossiers-heading"
          className={
            compact
              ? "text-xl font-bold tracking-tight sm:text-2xl"
              : "text-2xl font-bold tracking-tight sm:text-3xl"
          }
        >
          Explore three sample validation dossiers
        </h2>
        <p className="text-muted-foreground text-sm">
          These examples show how to read a verdict and download a report. Quotes, counts and budget
          signals are illustrative, not verified buyer demand.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {summaries.map((item) => (
          <Card
            key={item.slug}
            className="card-interactive flex flex-col justify-between border-indigo-100/90 bg-white/95 hover:border-indigo-200"
          >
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
                <div className="rounded-lg border border-indigo-100 bg-indigo-50/60 p-2.5">
                  <div className="text-[11px] font-medium text-indigo-700">Strong Proofs</div>
                  <div className="text-base font-bold text-indigo-950 tabular-nums">
                    {item.strongCount}
                  </div>
                </div>
                <div className="rounded-lg border border-emerald-100 bg-emerald-50/70 p-2.5">
                  <div className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                    <DollarSign className="size-3" />
                    Budget Proof
                  </div>
                  <div className="text-base font-bold text-emerald-950 tabular-nums">
                    {item.fundedCount}
                  </div>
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
                    Open Example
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
