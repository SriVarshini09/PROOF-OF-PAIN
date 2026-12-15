import type { SourceHealthEntry } from "@/db/schema";
import { classifyBudgetProofQuadrant, computeBudgetProofMatrix } from "@/lib/scoring/matrix";
import type { BudgetTier, IntentType } from "@/lib/scoring/leadRank";
import type { VerdictCode } from "@/lib/scoring/verdict";

export interface ExportEvidenceItem {
  id: string;
  source: string;
  canonicalUrl: string;
  authorHandle: string | null;
  authorPublicLink: string | null;
  publishedAt: string | Date;
  verifiedQuote: string;
  painScore: number;
  budgetTier: BudgetTier;
  budgetQuote: string | null;
  intentType: IntentType;
  leadRank: number;
}

export interface ScanExportPayload {
  scanId: string;
  productName: string;
  productUrl: string;
  verdict: VerdictCode | null;
  isPartial: boolean;
  strongCount: number;
  fundedCount: number;
  completedAt: string | Date | null;
  sourceHealth: Record<string, SourceHealthEntry>;
  evidence: ExportEvidenceItem[];
}

const VERDICT_LABELS: Record<VerdictCode, string> = {
  go: "Go",
  go_hobby_risk: "Go (Hobby-Risk Warning)",
  maybe: "Maybe",
  rethink: "Rethink",
  partial_scan: "Partial Scan",
};

function escapeCsvCell(value: unknown): string {
  const str = value === null || value === undefined ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toIsoString(value: string | Date | null): string {
  if (!value) return "";
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

export function formatScanAsCsv(payload: ScanExportPayload): string {
  const headers = [
    "lead_rank",
    "quadrant",
    "source",
    "pain_score",
    "budget_tier",
    "intent_type",
    "published_at",
    "author_handle",
    "author_public_link",
    "canonical_url",
    "verified_quote",
    "budget_quote",
  ];

  const rows = payload.evidence.map((item) => {
    const quadrant = classifyBudgetProofQuadrant({
      painScore: item.painScore,
      budgetTier: item.budgetTier,
    });
    return [
      item.leadRank,
      quadrant,
      item.source,
      item.painScore,
      item.budgetTier,
      item.intentType,
      toIsoString(item.publishedAt),
      item.authorHandle ?? "",
      item.authorPublicLink ?? "",
      item.canonicalUrl,
      item.verifiedQuote,
      item.budgetQuote ?? "",
    ]
      .map(escapeCsvCell)
      .join(",");
  });

  return [headers.join(","), ...rows].join("\r\n");
}

export function formatScanAsMarkdown(payload: ScanExportPayload): string {
  const verdictLabel = payload.verdict ? VERDICT_LABELS[payload.verdict] : "In Progress";
  const matrix = computeBudgetProofMatrix(payload.evidence);
  const lines: string[] = [
    `# Proof of Pain — Validation Report: ${payload.productName}`,
    "",
    `- **Scan ID:** ${payload.scanId}`,
    `- **Product URL:** ${payload.productUrl}`,
    `- **Verdict:** ${verdictLabel}${payload.isPartial ? " (Partial Scan — source health degraded)" : ""}`,
    `- **Strong Matches (Pain >= 4, <= 90d):** ${payload.strongCount}`,
    `- **Funded Matches (Budget Proof):** ${payload.fundedCount}`,
    `- **Verified Proof Cards:** ${payload.evidence.length}`,
    ...(payload.completedAt ? [`- **Completed At:** ${toIsoString(payload.completedAt)}`] : []),
    "",
    "## Budget-Proof 2x2 Matrix",
    "",
    "| Quadrant | Count |",
    "| --- | ---: |",
    `| Funded Pain (High Pain + Budget Proof) | ${matrix.funded_pain} |`,
    `| Hobby Trap (High Pain + No Budget) | ${matrix.hobby_trap} |`,
    `| Quiet Budget (Lower Pain + Budget Proof) | ${matrix.quiet_budget} |`,
    `| Low Signal (Lower Pain + No Budget) | ${matrix.low_signal} |`,
    "",
    "## Source Health Audit",
    "",
    "| Source | Status | Fetched | Latency (ms) | Notes |",
    "| --- | --- | ---: | ---: | --- |",
  ];

  const healthEntries = Object.values(payload.sourceHealth);
  if (healthEntries.length === 0) {
    lines.push("| (none recorded) | - | 0 | - | - |");
  } else {
    for (const entry of healthEntries) {
      lines.push(
        `| ${entry.source} | ${entry.status} | ${entry.fetchedCount} | ${entry.latencyMs ?? "-"} | ${entry.error ?? ""} |`
      );
    }
  }

  lines.push("", "## Verified Proof Cards", "");

  if (payload.evidence.length === 0) {
    lines.push("_No verified evidence items recorded for this scan._");
  } else {
    payload.evidence.forEach((item, index) => {
      const quadrant = classifyBudgetProofQuadrant({
        painScore: item.painScore,
        budgetTier: item.budgetTier,
      });
      lines.push(
        `### ${index + 1}. [Rank ${item.leadRank}] ${item.source} — Pain ${item.painScore}/5 | Budget: ${item.budgetTier} | ${quadrant}`,
        "",
        `> "${item.verifiedQuote}"`,
        ""
      );
      if (item.budgetQuote) {
        lines.push(`- **Budget Proof Quote:** "${item.budgetQuote}"`);
      }
      lines.push(
        `- **Intent:** ${item.intentType}`,
        `- **Published:** ${toIsoString(item.publishedAt)}`,
        ...(item.authorHandle
          ? [
              `- **Author:** ${item.authorPublicLink ? `[${item.authorHandle}](${item.authorPublicLink})` : item.authorHandle}`,
            ]
          : []),
        `- **Source Link:** ${item.canonicalUrl}`,
        ""
      );
    });
  }

  return lines.join("\n");
}
