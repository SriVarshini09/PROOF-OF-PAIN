"use client";

import { Layers, X } from "lucide-react";
import type { PainCluster } from "@/db/schema";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

interface PainClustersSummaryProps {
  clusters: PainCluster[];
  selectedClusterId: string | null;
  onSelectCluster: (clusterId: string | null) => void;
}

export function PainClustersSummary({
  clusters,
  selectedClusterId,
  onSelectCluster,
}: PainClustersSummaryProps) {
  if (clusters.length === 0) {
    return null;
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <Layers className="size-4" />
          Semantic Pain Theme Clusters ({clusters.length})
        </CardTitle>
        {selectedClusterId ? (
          <button
            type="button"
            onClick={() => onSelectCluster(null)}
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-xs underline underline-offset-4"
          >
            <X className="size-3" />
            Clear cluster filter
          </button>
        ) : null}
      </CardHeader>
      <CardContent className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {clusters.map((cluster) => {
          const isSelected = selectedClusterId === cluster.id;
          const fundedPct = Math.round((cluster.fundedRatio ?? 0) * 100);
          const count = cluster.evidenceIdsJson?.length ?? 0;
          return (
            <button
              key={cluster.id}
              type="button"
              onClick={() => onSelectCluster(isSelected ? null : cluster.id)}
              className={`rounded-lg border p-3.5 text-left transition ${
                isSelected
                  ? "border-primary bg-primary/5 ring-primary/20 ring-2"
                  : "hover:border-foreground/30 bg-card"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-sm leading-snug font-semibold">{cluster.label}</h3>
                <Badge variant="secondary" className="shrink-0 text-[11px]">
                  {count} {count === 1 ? "quote" : "quotes"}
                </Badge>
              </div>
              <p className="text-muted-foreground mt-1.5 text-xs leading-relaxed">
                {cluster.summary}
              </p>
              <div className="mt-3 space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-muted-foreground">Budget-Proof Ratio</span>
                  <span className="font-semibold tabular-nums">{fundedPct}%</span>
                </div>
                <div className="bg-secondary h-1.5 w-full overflow-hidden rounded-full">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all"
                    style={{ width: `${fundedPct}%` }}
                  />
                </div>
              </div>
            </button>
          );
        })}
      </CardContent>
    </Card>
  );
}
