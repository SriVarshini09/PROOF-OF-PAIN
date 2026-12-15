import type { BudgetTier } from "./leadRank";

export type BudgetProofQuadrant = "funded_pain" | "hobby_trap" | "quiet_budget" | "low_signal";

export interface MatrixEvidenceInput {
  painScore: number;
  budgetTier: BudgetTier;
}

export interface BudgetProofMatrixSummary {
  funded_pain: number;
  hobby_trap: number;
  quiet_budget: number;
  low_signal: number;
  total: number;
}

export const QUADRANT_META: Record<
  BudgetProofQuadrant,
  {
    label: string;
    subtitle: string;
    description: string;
  }
> = {
  funded_pain: {
    label: "Funded Pain",
    subtitle: "High Pain (4-5) + Budget Proof",
    description:
      "Acute buyers paying incumbents or burning expensive workaround time. Prioritize first.",
  },
  hobby_trap: {
    label: "Hobby Trap",
    subtitle: "High Pain (4-5) + No Budget Proof",
    description:
      "Loud complaints with zero commercial spend signal. Validate willingness to pay before building.",
  },
  quiet_budget: {
    label: "Quiet Budget",
    subtitle: "Lower Pain (1-3) + Budget Proof",
    description:
      "Active spenders or paid workarounds with milder friction. Good for wedge/expansion plays.",
  },
  low_signal: {
    label: "Low Signal",
    subtitle: "Lower Pain (1-3) + No Budget Proof",
    description: "Casual discussion without urgent pain or commercial intent.",
  },
};

export function classifyBudgetProofQuadrant(item: MatrixEvidenceInput): BudgetProofQuadrant {
  const highPain = item.painScore >= 4;
  const hasBudget = item.budgetTier !== "none";

  if (highPain && hasBudget) return "funded_pain";
  if (highPain && !hasBudget) return "hobby_trap";
  if (!highPain && hasBudget) return "quiet_budget";
  return "low_signal";
}

export function computeBudgetProofMatrix(
  items: readonly MatrixEvidenceInput[]
): BudgetProofMatrixSummary {
  const summary: BudgetProofMatrixSummary = {
    funded_pain: 0,
    hobby_trap: 0,
    quiet_budget: 0,
    low_signal: 0,
    total: items.length,
  };

  for (const item of items) {
    const q = classifyBudgetProofQuadrant(item);
    summary[q] += 1;
  }

  return summary;
}
