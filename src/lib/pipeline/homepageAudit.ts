import { createAnthropic } from "@ai-sdk/anthropic";
import { generateObject } from "ai";
import { z } from "zod";
import type {
  HeroRewriteItem,
  HomepageMismatchItem,
  InferredIcp,
  ObjectionItem,
} from "@/db/schema";
import { getEnv } from "@/lib/env";
import { SONNET_MODEL_ID } from "./extractProblems";

export const MIN_AUDIT_PAIN_SCORE = 4;
export const MAX_AUDIT_QUOTES = 25;
export const MAX_AUDIT_OBJECTIONS = 3;

export interface AuditEvidenceQuote {
  id: string;
  verifiedQuote: string;
  budgetQuote?: string | null;
  budgetTier: string;
  painScore: number;
  intentType: string;
  leadRank: number;
}

export const homepageMismatchItemSchema = z.object({
  homepageCopy: z.string().trim().min(3).max(400),
  buyerLanguage: z.string().trim().min(3).max(400),
  explanation: z.string().trim().min(5).max(500),
  evidenceItemIds: z.array(z.string().trim().min(1)).min(1),
});

export const heroRewriteItemSchema = z.object({
  headline: z.string().trim().min(5).max(200),
  subheadline: z.string().trim().min(10).max(360),
  rationale: z.string().trim().min(5).max(400),
  evidenceItemIds: z.array(z.string().trim().min(1)).min(1),
});

export const objectionItemSchema = z.object({
  objection: z.string().trim().min(5).max(260),
  suggestedResponse: z.string().trim().min(10).max(480),
  evidenceItemIds: z.array(z.string().trim().min(1)).min(1),
});

export const homepageAuditOutputSchema = z.object({
  mismatches: z.array(homepageMismatchItemSchema).max(8),
  heroRewrites: z.array(heroRewriteItemSchema).max(4),
  objections: z.array(objectionItemSchema).max(5),
});

export type HomepageAuditOutput = z.infer<typeof homepageAuditOutputSchema>;

export interface HomepageAuditResult {
  mismatches: HomepageMismatchItem[];
  heroRewrites: HeroRewriteItem[];
  objections: ObjectionItem[];
  droppedCitationCount: number;
  droppedItemCount: number;
}

export type HomepageAuditGeneratorFn = (prompt: string) => Promise<HomepageAuditOutput>;

export interface RunHomepageAuditInput {
  productName: string;
  rawHomepageMd: string | null | undefined;
  icp?: InferredIcp | null;
  evidence: AuditEvidenceQuote[];
}

export interface RunHomepageAuditOptions {
  anthropicApiKey?: string;
  generator?: HomepageAuditGeneratorFn;
}

/**
 * Enforces the verbatim evidence lock on Homepage Copy Audits:
 * strips any evidenceItemId not present in the scan's verified evidence set,
 * deduplicates remaining IDs, and drops items left with zero valid citations.
 */
export function sanitizeAuditCitations(
  raw: HomepageAuditOutput,
  validEvidenceIds: ReadonlySet<string>
): HomepageAuditResult {
  let droppedCitationCount = 0;
  let droppedItemCount = 0;

  const filterIds = (ids: readonly string[]): string[] => {
    const seen = new Set<string>();
    const kept: string[] = [];
    for (const id of ids) {
      if (!validEvidenceIds.has(id)) {
        droppedCitationCount += 1;
        continue;
      }
      if (!seen.has(id)) {
        seen.add(id);
        kept.push(id);
      }
    }
    return kept;
  };

  const mismatches: HomepageMismatchItem[] = [];
  for (const item of raw.mismatches) {
    const evidenceItemIds = filterIds(item.evidenceItemIds);
    if (evidenceItemIds.length === 0) {
      droppedItemCount += 1;
      continue;
    }
    mismatches.push({
      homepageCopy: item.homepageCopy,
      buyerLanguage: item.buyerLanguage,
      explanation: item.explanation,
      evidenceItemIds,
    });
  }

  const heroRewrites: HeroRewriteItem[] = [];
  for (const item of raw.heroRewrites) {
    const evidenceItemIds = filterIds(item.evidenceItemIds);
    if (evidenceItemIds.length === 0) {
      droppedItemCount += 1;
      continue;
    }
    heroRewrites.push({
      headline: item.headline,
      subheadline: item.subheadline,
      rationale: item.rationale,
      evidenceItemIds,
    });
  }

  const objections: ObjectionItem[] = [];
  for (const item of raw.objections) {
    const evidenceItemIds = filterIds(item.evidenceItemIds);
    if (evidenceItemIds.length === 0) {
      droppedItemCount += 1;
      continue;
    }
    objections.push({
      objection: item.objection,
      suggestedResponse: item.suggestedResponse,
      evidenceItemIds,
    });
    if (objections.length >= MAX_AUDIT_OBJECTIONS) {
      break;
    }
  }

  return {
    mismatches,
    heroRewrites,
    objections,
    droppedCitationCount,
    droppedItemCount,
  };
}

function buildHomepageAuditPrompt(
  productName: string,
  homepageMd: string,
  quotes: AuditEvidenceQuote[],
  icp?: InferredIcp | null
): string {
  const quoteLines = quotes
    .map(
      (q) =>
        `- [id=${q.id} | pain=${q.painScore} | budget=${q.budgetTier} | intent=${q.intentType}] "${q.verifiedQuote}"${q.budgetQuote ? ` (Budget proof: "${q.budgetQuote}")` : ""}`
    )
    .join("\n");

  return [
    `You are a B2B SaaS positioning & conversion copywriter auditing "${productName}" (ICP: ${icp?.targetRole ?? "B2B buyers"}).`,
    "Compare the founder's live homepage copy against the verified buyer quotes below.",
    "",
    "STRICT RULES:",
    "1. Every item in mismatches, heroRewrites, and objections MUST cite one or more exact id values from the VERIFIED BUYER QUOTES list below in evidenceItemIds. Never invent or alter IDs.",
    "2. mismatches: 2 to 5 concrete jargon-vs-buyer diffs contrasting abstract homepage phrases with exact buyer language.",
    "3. heroRewrites: 2 to 3 quote-cited hero headline + subheadline rewrites grounded directly in buyer wording.",
    "4. objections: top 3 incumbent / switching objections buyers raise, paired with a crisp evidence-backed response.",
    "",
    "HOMEPAGE COPY (Markdown):",
    homepageMd.slice(0, 7000),
    "",
    "VERIFIED BUYER QUOTES (pain_score >= 4):",
    quoteLines,
  ].join("\n");
}

function buildHeuristicHomepageAudit(
  productName: string,
  homepageMd: string,
  quotes: AuditEvidenceQuote[]
): HomepageAuditOutput {
  const firstLine =
    homepageMd
      .split(/\n+/)
      .map((line) => line.replace(/^#+\s*/, "").trim())
      .find((line) => line.length >= 12) ?? `${productName} homepage positioning`;

  const topQuotes = quotes.slice(0, 3);
  const primary = topQuotes[0]!;
  const allIds = topQuotes.map((q) => q.id);

  return {
    mismatches: topQuotes.map((q) => ({
      homepageCopy: firstLine.slice(0, 160),
      buyerLanguage: q.verifiedQuote.slice(0, 200),
      explanation:
        "Homepage copy speaks in product-centric terms while buyers describe concrete operational friction and switching triggers.",
      evidenceItemIds: [q.id],
    })),
    heroRewrites: [
      {
        headline: `Stop wasting time on what buyers call "${primary.verifiedQuote.slice(0, 64)}"`,
        subheadline: `${productName} eliminates the manual workarounds and incumbent limits teams report across public buyer threads.`,
        rationale: "Mirrors exact verified buyer language from high-pain threads.",
        evidenceItemIds: allIds,
      },
    ],
    objections: topQuotes.slice(0, MAX_AUDIT_OBJECTIONS).map((q) => ({
      objection: `Switching cost or skepticism about replacing an existing workflow ("${q.verifiedQuote.slice(0, 90)}")`,
      suggestedResponse:
        "Show a side-by-side migration path and address the exact workflow bottleneck cited by buyers.",
      evidenceItemIds: [q.id],
    })),
  };
}

export async function runHomepageAudit(
  input: RunHomepageAuditInput,
  options: RunHomepageAuditOptions = {}
): Promise<HomepageAuditResult | null> {
  const homepageMd = (input.rawHomepageMd ?? "").trim();
  if (!homepageMd) {
    return null;
  }

  const strongQuotes = input.evidence
    .filter((item) => item.painScore >= MIN_AUDIT_PAIN_SCORE)
    .sort((a, b) => b.leadRank - a.leadRank || b.painScore - a.painScore)
    .slice(0, MAX_AUDIT_QUOTES);

  if (strongQuotes.length === 0) {
    return null;
  }

  const validEvidenceIds = new Set(input.evidence.map((item) => item.id));
  const prompt = buildHomepageAuditPrompt(input.productName, homepageMd, strongQuotes, input.icp);

  let rawOutput: HomepageAuditOutput;
  if (options.generator) {
    rawOutput = homepageAuditOutputSchema.parse(await options.generator(prompt));
  } else {
    const apiKey = options.anthropicApiKey ?? getEnv().ANTHROPIC_API_KEY;
    if (!apiKey) {
      rawOutput = buildHeuristicHomepageAudit(input.productName, homepageMd, strongQuotes);
    } else {
      const anthropic = createAnthropic({ apiKey });
      const { object } = await generateObject({
        model: anthropic(SONNET_MODEL_ID),
        schema: homepageAuditOutputSchema,
        prompt,
        temperature: 0.2,
      });
      rawOutput = homepageAuditOutputSchema.parse(object);
    }
  }

  return sanitizeAuditCitations(rawOutput, validEvidenceIds);
}
