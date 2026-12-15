"use client";

import {
  QUADRANT_META,
  type BudgetProofMatrixSummary,
  type BudgetProofQuadrant,
} from "@/lib/scoring/matrix";
import { cn } from "@/lib/utils";

interface BudgetProofMatrixProps {
  isExample?: boolean;
  matrix: BudgetProofMatrixSummary;
  selectedQuadrant: BudgetProofQuadrant | "all";
  onSelectQuadrant: (quadrant: BudgetProofQuadrant | "all") => void;
}

const QUADRANT_ORDER: readonly BudgetProofQuadrant[] = [
  "funded_pain",
  "hobby_trap",
  "quiet_budget",
  "low_signal",
];

const QUADRANT_STYLES: Record<BudgetProofQuadrant, string> = {
  funded_pain: "border-emerald-300 bg-emerald-50/70 hover:bg-emerald-50",
  hobby_trap: "border-amber-300 bg-amber-50/70 hover:bg-amber-50",
  quiet_budget: "border-sky-300 bg-sky-50/70 hover:bg-sky-50",
  low_signal: "border-border bg-secondary/40 hover:bg-secondary/70",
};

export function BudgetProofMatrix({
  isExample = false,
  matrix,
  selectedQuadrant,
  onSelectQuadrant,
}: BudgetProofMatrixProps) {
  return (
    <div className="bg-card rounded-xl border p-5 shadow-xs">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold">Budget-Proof 2x2 Matrix</h2>
          <p className="text-muted-foreground text-xs">
            Separates commercial Funded Pain from zero-budget Hobby Traps. Click a quadrant to
            filter proof cards.
          </p>
        </div>
        {selectedQuadrant !== "all" ? (
          <button
            type="button"
            onClick={() => onSelectQuadrant("all")}
            className="text-primary text-xs font-medium underline underline-offset-4"
          >
            Clear quadrant filter ({matrix.total} total)
          </button>
        ) : (
          <span className="text-muted-foreground text-xs">
            {matrix.total} {isExample ? "sample" : "verified"} items
          </span>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {QUADRANT_ORDER.map((quadrant) => {
          const meta = QUADRANT_META[quadrant];
          const count = matrix[quadrant];
          const isSelected = selectedQuadrant === quadrant;
          const pct = matrix.total > 0 ? Math.round((count / matrix.total) * 100) : 0;

          return (
            <button
              key={quadrant}
              type="button"
              onClick={() => onSelectQuadrant(isSelected ? "all" : quadrant)}
              className={cn(
                "flex flex-col items-start rounded-xl border p-4 text-left transition",
                QUADRANT_STYLES[quadrant],
                isSelected && "ring-primary ring-2 ring-offset-1"
              )}
            >
              <div className="flex w-full items-baseline justify-between gap-2">
                <span className="text-sm font-semibold">{meta.label}</span>
                <span className="text-2xl font-bold tabular-nums">{count}</span>
              </div>
              <div className="text-muted-foreground mt-0.5 flex w-full items-center justify-between text-xs">
                <span>{meta.subtitle}</span>
                <span className="tabular-nums">{pct}%</span>
              </div>
              <p className="text-muted-foreground mt-2 text-xs leading-relaxed">
                {meta.description}
              </p>
            </button>
          );
        })}
      </div>
    </div>
  );
}
