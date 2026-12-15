export const MAX_EVIDENCE_AGE_DAYS = 90;
export const MIN_NORMALIZED_QUOTE_LENGTH = 8;

export type EvidenceRejectionReason =
  | "self_promotion"
  | "invalid_published_at"
  | "older_than_90_days"
  | "unverified_quote"
  | "unverified_budget_quote";

export interface EvidenceGateInput {
  excerptClean: string;
  verifiedQuote: string;
  budgetQuote?: string | null;
  isSelfPromo?: boolean;
  publishedAt: Date | string;
  now?: Date;
}

export interface EvidenceGateResult {
  accepted: boolean;
  reasons: EvidenceRejectionReason[];
  ageDays: number | null;
}

export function normalizeForQuoteMatch(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[\u2018\u2019\u201A\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"')
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/[\u00A0\u200B\u200C\u200D\uFEFF]/g, " ")
    .toLowerCase()
    .replace(/[^a-z0-9'$%@#/+.-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function verifyVerbatimQuote(excerptClean: string, quote: string): boolean {
  const normalizedExcerpt = normalizeForQuoteMatch(excerptClean);
  const normalizedQuote = normalizeForQuoteMatch(quote);

  if (!normalizedExcerpt || normalizedQuote.length < MIN_NORMALIZED_QUOTE_LENGTH) {
    return false;
  }

  return normalizedExcerpt.includes(normalizedQuote);
}

export function computeAgeDays(publishedAt: Date | string, now: Date = new Date()): number | null {
  const parsed = publishedAt instanceof Date ? publishedAt : new Date(publishedAt);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }

  const diffMs = now.getTime() - parsed.getTime();
  return diffMs / (1000 * 60 * 60 * 24);
}

export function verifyEvidenceGate(input: EvidenceGateInput): EvidenceGateResult {
  const reasons: EvidenceRejectionReason[] = [];
  const now = input.now ?? new Date();

  if (input.isSelfPromo) {
    reasons.push("self_promotion");
  }

  const ageDays = computeAgeDays(input.publishedAt, now);
  if (ageDays === null) {
    reasons.push("invalid_published_at");
  } else if (ageDays > MAX_EVIDENCE_AGE_DAYS) {
    reasons.push("older_than_90_days");
  }

  if (!verifyVerbatimQuote(input.excerptClean, input.verifiedQuote)) {
    reasons.push("unverified_quote");
  }

  if (
    typeof input.budgetQuote === "string" &&
    input.budgetQuote.trim().length > 0 &&
    !verifyVerbatimQuote(input.excerptClean, input.budgetQuote)
  ) {
    reasons.push("unverified_budget_quote");
  }

  return {
    accepted: reasons.length === 0,
    reasons,
    ageDays,
  };
}
