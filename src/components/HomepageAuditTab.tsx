"use client";

import { useState } from "react";
import {
  ArrowRight,
  Check,
  Copy,
  ExternalLink,
  FileWarning,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import type { HomepageAudit } from "@/db/schema";
import type { StreamedEvidenceItem } from "@/hooks/useScanStream";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface HomepageAuditTabProps {
  isExample?: boolean;
  audit: HomepageAudit | null;
  evidenceById: ReadonlyMap<string, StreamedEvidenceItem>;
  isRunning: boolean;
}

export function HomepageAuditTab({
  isExample = false,
  audit,
  evidenceById,
  isRunning,
}: HomepageAuditTabProps) {
  const [copiedHeroIdx, setCopiedHeroIdx] = useState<number | null>(null);

  const handleCopyHero = async (idx: number, headline: string, subheadline: string) => {
    try {
      await navigator.clipboard.writeText(`${headline}\n\n${subheadline}`);
      setCopiedHeroIdx(idx);
      setTimeout(() => setCopiedHeroIdx(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  if (!audit) {
    return (
      <Card>
        <CardContent className="text-muted-foreground py-12 text-center text-sm">
          {isRunning
            ? "Running Homepage Language Mismatch Audit against verified buyer quotes…"
            : "No homepage copy audit available for this scan (requires homepage copy and at least one strong Pain ≥ 4 quote)."}
        </CardContent>
      </Card>
    );
  }

  const renderCitedQuotes = (ids: string[]) => {
    const items = ids
      .map((id) => evidenceById.get(id))
      .filter((item): item is StreamedEvidenceItem => Boolean(item));
    if (items.length === 0) return null;
    return (
      <div className="flex flex-wrap gap-1.5 pt-2">
        {items.map((ev) => (
          <a
            key={ev.id}
            href={isExample ? undefined : ev.canonicalUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={ev.verifiedQuote}
            className="bg-secondary hover:bg-secondary/80 text-secondary-foreground inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition"
          >
            <span className="max-w-[220px] truncate">&ldquo;{ev.verifiedQuote}&rdquo;</span>
            {!isExample && <ExternalLink className="size-3 shrink-0" />}
          </a>
        ))}
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Jargon vs Buyer Mismatches */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FileWarning className="size-4" />
            Jargon vs. Buyer Language Mismatches ({audit.mismatchesJson.length})
          </CardTitle>
          <CardDescription>
            {isExample
              ? "Each edit references sample quotes."
              : "Every diff is locked to verified buyer quotes from this scan."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {audit.mismatchesJson.length === 0 ? (
            <p className="text-muted-foreground text-sm">No mismatches detected.</p>
          ) : (
            audit.mismatchesJson.map((item, idx) => (
              <div key={idx} className="space-y-2.5 rounded-lg border p-4">
                <div className="grid gap-3 md:grid-cols-[1fr_auto_1fr] md:items-center">
                  <div className="rounded-md border border-red-200 bg-red-50/70 p-3">
                    <div className="text-[11px] font-semibold tracking-wide text-red-800 uppercase">
                      Your Homepage Copy
                    </div>
                    <p className="mt-1 text-sm text-red-950">{item.homepageCopy}</p>
                  </div>
                  <ArrowRight className="text-muted-foreground hidden size-4 md:block" />
                  <div className="rounded-md border border-emerald-200 bg-emerald-50/70 p-3">
                    <div className="text-[11px] font-semibold tracking-wide text-emerald-800 uppercase">
                      {isExample ? "Sample Buyer Language" : "Verified Buyer Language"}
                    </div>
                    <p className="mt-1 text-sm text-emerald-950">
                      &ldquo;{item.buyerLanguage}&rdquo;
                    </p>
                  </div>
                </div>
                <p className="text-muted-foreground text-xs leading-relaxed">{item.explanation}</p>
                {renderCitedQuotes(item.evidenceItemIds)}
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Quote-Cited Hero Rewrites */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="size-4" />
            Quote-Cited Hero Rewrites ({audit.heroRewritesJson.length})
          </CardTitle>
          <CardDescription>
            Drop-in hero headline and subheadline variants grounded in{" "}
            {isExample ? "sample" : "verified"} buyer quotes.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {audit.heroRewritesJson.map((hero, idx) => (
            <div key={idx} className="space-y-2 rounded-lg border p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <Badge variant="outline">Option {idx + 1}</Badge>
                  <h3 className="text-lg font-bold tracking-tight">{hero.headline}</h3>
                  <p className="text-muted-foreground text-sm">{hero.subheadline}</p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => handleCopyHero(idx, hero.headline, hero.subheadline)}
                >
                  {copiedHeroIdx === idx ? (
                    <>
                      <Check className="size-3.5" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="size-3.5" />
                      Copy Hero
                    </>
                  )}
                </Button>
              </div>
              <p className="text-muted-foreground text-xs">{hero.rationale}</p>
              {renderCitedQuotes(hero.evidenceItemIds)}
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Top 3 Incumbent Objections */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="size-4" />
            Top Incumbent &amp; Switching Objections ({audit.objectionsJson.length})
          </CardTitle>
          <CardDescription>
            Address these buyer objections above the fold or in your migration FAQ.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-3">
          {audit.objectionsJson.map((obj, idx) => (
            <div
              key={idx}
              className="flex flex-col justify-between space-y-2 rounded-lg border p-4"
            >
              <div className="space-y-2">
                <Badge variant="secondary">Objection {idx + 1}</Badge>
                <h4 className="text-sm font-semibold">{obj.objection}</h4>
                <p className="text-muted-foreground text-xs leading-relaxed">
                  {obj.suggestedResponse}
                </p>
              </div>
              {renderCitedQuotes(obj.evidenceItemIds)}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
