import { createOpenAI } from "@ai-sdk/openai";
import { embedMany } from "ai";
import { checkDomainPolicy } from "@/lib/compliance/domainGuard";
import { scrubPii } from "@/lib/compliance/piiScrubber";
import { MAX_EVIDENCE_AGE_DAYS, computeAgeDays } from "@/lib/compliance/quoteVerifier";
import { canonicalizeUrl, type RawCandidate } from "@/lib/connectors/types";
import { getEnv } from "@/lib/env";

export const MAX_PREFILTER_CANDIDATES = 80;
export const DEFAULT_SEMANTIC_DEDUPE_THRESHOLD = 0.9;
export const MIN_EXCERPT_LENGTH = 40;
const LOCAL_EMBEDDING_DIMS = 128;

export interface PrefilteredCandidate extends RawCandidate {
  excerptClean: string;
  titleClean: string;
  ageDays: number;
  intentPreRank: number;
  piiRedactionsCount: number;
  embedding: number[] | null;
}

export interface PrefilterStageStats {
  inputCount: number;
  afterCanonicalDedupe: number;
  afterDomainBlocklist: number;
  afterAgeCutoff: number;
  afterSeoAndBotFilter: number;
  afterPiiScrub: number;
  afterSemanticDedupe: number;
  finalCount: number;
  usedOpenAiEmbeddings: boolean;
}

export interface PrefilterResult {
  candidates: PrefilteredCandidate[];
  stats: PrefilterStageStats;
}

export type EmbeddingFn = (texts: string[]) => Promise<number[][]>;

export interface PrefilterOptions {
  now?: Date;
  maxCandidates?: number;
  semanticThreshold?: number;
  embedder?: EmbeddingFn;
  openAiApiKey?: string;
}

const SEO_LISTICLE_TITLE_PATTERNS: readonly RegExp[] = [
  /\btop\s+\d{1,2}\s+(?:best\s+)?[a-z0-9\s-]+(?:tools|alternatives|apps|platforms|software)\b/i,
  /\b\d{1,2}\s+best\s+[a-z0-9\s-]+(?:in\s+20\d{2}|for\s+)\b/i,
  /\bultimate\s+guide\s+to\b/i,
  /\bcomplete\s+guide\s+to\b/i,
  /\b(?:best|top)\s+[a-z0-9\s-]+\s+alternatives\s+(?:in\s+)?20\d{2}\b/i,
  /\bcompared\s*:\s*which\s+is\s+best\b/i,
];

const SELF_PROMO_PATTERNS: readonly RegExp[] = [
  /\b(?:we\s+just\s+launched|check\s+out\s+my\s+new\s+(?:saas|tool|app)|use\s+code\s+[A-Z0-9]{4,}\s+for\s+\d+%\s+off)\b/i,
  /\b(?:sponsor(?:ed)?\s+post|affiliate\s+links?\s+below|sign\s+up\s+with\s+my\s+referral)\b/i,
];

const BOT_AUTHOR_PATTERNS: readonly RegExp[] = [
  /\[bot\]$/i,
  /^(?:dependabot|renovate|github-actions|codecov|stale|vercel|netlify|snyk-bot|mergify|allcontributors)$/i,
];

const HIGH_INTENT_KEYWORDS: ReadonlyArray<{ pattern: RegExp; weight: number }> = [
  {
    pattern: /\b(?:paying|spend(?:ing)?|billed|cost(?:s|ing)?|invoice|budget|subscription)\b/i,
    weight: 14,
  },
  {
    pattern: /\$\s*\d+(?:,\d{3})*(?:\.\d+)?(?:\s*\/?\s*(?:mo|month|yr|year|seat|user))?/i,
    weight: 16,
  },
  {
    pattern:
      /\b(?:alternative\s+to|switching\s+(?:from|away)|migrating\s+(?:from|off)|looking\s+for\s+(?:a|an)\s+(?:replacement|alternative))\b/i,
    weight: 15,
  },
  {
    pattern:
      /\b(?:workaround|hacked\s+together|custom\s+script|built\s+our\s+own|manual(?:ly)?)\b/i,
    weight: 10,
  },
  {
    pattern:
      /\b(?:frustrat(?:ed|ing)|broken|painful|terrible|nightmare|unusable|wontfix|enterprise[- ]only)\b/i,
    weight: 9,
  },
  {
    pattern: /\b(?:deadline|launch(?:ing)?|audit|compliance|soc\s*2|hipaa|production\s+outage)\b/i,
    weight: 8,
  },
];

export function isSeoListicleOrBot(candidate: RawCandidate): boolean {
  const author = (candidate.authorHandle ?? "").trim();
  if (author && BOT_AUTHOR_PATTERNS.some((re) => re.test(author))) {
    return true;
  }

  const title = candidate.title.trim();
  if (SEO_LISTICLE_TITLE_PATTERNS.some((re) => re.test(title))) {
    return true;
  }

  const excerpt = candidate.excerpt.trim();
  if (excerpt.length < MIN_EXCERPT_LENGTH) {
    return true;
  }

  if (SELF_PROMO_PATTERNS.some((re) => re.test(excerpt))) {
    return true;
  }

  return false;
}

export function computeCosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length === 0 || a.length !== b.length) {
    return 0;
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    const va = a[i]!;
    const vb = b[i]!;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) {
    return 0;
  }
  return dot / denom;
}

function fnv1aHash(token: string): number {
  let hash = 2166136261;
  for (let i = 0; i < token.length; i += 1) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Deterministic local TF-hashed vector for offline semantic deduplication when
 * OPENAI_API_KEY is not configured.
 */
export function buildLocalTextVector(text: string, dims = LOCAL_EMBEDDING_DIMS): number[] {
  const vec = new Array<number>(dims).fill(0);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2);

  if (tokens.length === 0) {
    return vec;
  }

  for (let i = 0; i < tokens.length; i += 1) {
    const unigram = tokens[i]!;
    const idx = fnv1aHash(unigram) % dims;
    vec[idx] = (vec[idx] ?? 0) + 1;

    if (i + 1 < tokens.length) {
      const bigram = `${unigram}_${tokens[i + 1]!}`;
      const bIdx = fnv1aHash(bigram) % dims;
      vec[bIdx] = (vec[bIdx] ?? 0) + 1.5;
    }
  }

  let norm = 0;
  for (let i = 0; i < dims; i += 1) {
    norm += vec[i]! * vec[i]!;
  }
  const mag = Math.sqrt(norm);
  if (mag > 0) {
    for (let i = 0; i < dims; i += 1) {
      vec[i] = vec[i]! / mag;
    }
  }

  return vec;
}

export function computeIntentPreRank(candidate: {
  titleClean: string;
  excerptClean: string;
  ageDays: number;
  engagementScore: number;
  isCompetitorGraveyard?: boolean;
}): number {
  const combined = `${candidate.titleClean}\n${candidate.excerptClean}`;
  let score = 0;

  for (const { pattern, weight } of HIGH_INTENT_KEYWORDS) {
    if (pattern.test(combined)) {
      score += weight;
    }
  }

  // Freshness boost (0..20)
  if (candidate.ageDays <= 7) score += 20;
  else if (candidate.ageDays <= 30) score += 14;
  else if (candidate.ageDays <= 60) score += 8;
  else if (candidate.ageDays <= 90) score += 4;

  // Engagement boost (0..15)
  score += Math.min(15, Math.round(Math.log2(Math.max(0, candidate.engagementScore) + 1) * 3));

  // Competitor graveyard boost
  if (candidate.isCompetitorGraveyard) {
    score += 12;
  }

  return score;
}

async function generateEmbeddings(
  texts: string[],
  options?: PrefilterOptions
): Promise<{ vectors: number[][]; persistable: boolean }> {
  if (texts.length === 0) {
    return { vectors: [], persistable: false };
  }

  if (options?.embedder) {
    const vectors = await options.embedder(texts);
    const persistable = vectors.length > 0 && vectors[0]?.length === 1536;
    return { vectors, persistable };
  }

  const apiKey = options?.openAiApiKey ?? getEnv().OPENAI_API_KEY;
  if (apiKey) {
    try {
      const openai = createOpenAI({ apiKey });
      const { embeddings } = await embedMany({
        model: openai.embedding("text-embedding-3-small"),
        values: texts.map((t) => t.slice(0, 4000)),
      });
      return { vectors: embeddings, persistable: true };
    } catch {
      // Fall back to deterministic local cosine vectors if embedding API fails
    }
  }

  return {
    vectors: texts.map((t) => buildLocalTextVector(t)),
    persistable: false,
  };
}

/**
 * 7-Stage Zero-Cost Pre-Filter & Semantic Deduplication Pipeline:
 * 1. Canonical URL dedupe
 * 2. Domain blocklist (Phase 0 domainGuard)
 * 3. 90-day cutoff
 * 4. SEO / listicle / bot filter
 * 5. Zero-PII scrub (Phase 0 piiScrubber)
 * 6. Semantic deduplication via cosine similarity (OpenAI text-embedding-3-small or local cosine)
 * 7. Intent pre-rank capping at 80 candidates
 */
export async function runPrefilterPipeline(
  rawCandidates: RawCandidate[],
  options: PrefilterOptions = {}
): Promise<PrefilterResult> {
  const now = options.now ?? new Date();
  const maxCandidates = options.maxCandidates ?? MAX_PREFILTER_CANDIDATES;
  const semanticThreshold = options.semanticThreshold ?? DEFAULT_SEMANTIC_DEDUPE_THRESHOLD;

  const inputCount = rawCandidates.length;

  // Stage 1: Canonical URL dedupe (keep highest engagement / richest excerpt)
  const byCanonicalUrl = new Map<string, RawCandidate>();
  for (const candidate of rawCandidates) {
    const canonical = canonicalizeUrl(candidate.canonicalUrl || candidate.url);
    const existing = byCanonicalUrl.get(canonical);
    if (
      !existing ||
      candidate.engagementScore > existing.engagementScore ||
      candidate.excerpt.length > existing.excerpt.length
    ) {
      byCanonicalUrl.set(canonical, { ...candidate, canonicalUrl: canonical });
    }
  }
  const stage1 = Array.from(byCanonicalUrl.values());

  // Stage 2: Domain blocklist
  const stage2 = stage1.filter(
    (c) => checkDomainPolicy(c.canonicalUrl).allowed && checkDomainPolicy(c.url).allowed
  );

  // Stage 3: 90-day cutoff
  const stage3: Array<{ candidate: RawCandidate; ageDays: number }> = [];
  for (const candidate of stage2) {
    const ageDays = computeAgeDays(candidate.publishedAt, now);
    if (ageDays !== null && ageDays >= -1 && ageDays <= MAX_EVIDENCE_AGE_DAYS) {
      stage3.push({ candidate, ageDays: Math.max(0, ageDays) });
    }
  }

  // Stage 4: SEO / listicle / bot filter
  const stage4 = stage3.filter(({ candidate }) => !isSeoListicleOrBot(candidate));

  // Stage 5: Zero-PII scrub
  const stage5: PrefilteredCandidate[] = stage4.map(({ candidate, ageDays }) => {
    const excerptScrub = scrubPii(candidate.excerpt);
    const titleScrub = scrubPii(candidate.title);
    const authorScrub = candidate.authorHandle ? scrubPii(candidate.authorHandle) : null;
    const preRank = computeIntentPreRank({
      titleClean: titleScrub.cleanText,
      excerptClean: excerptScrub.cleanText,
      ageDays,
      engagementScore: candidate.engagementScore,
      isCompetitorGraveyard: candidate.isCompetitorGraveyard,
    });

    return {
      ...candidate,
      authorHandle: authorScrub ? authorScrub.cleanText : null,
      excerptClean: excerptScrub.cleanText,
      titleClean: titleScrub.cleanText,
      ageDays,
      intentPreRank: preRank,
      piiRedactionsCount:
        excerptScrub.redactionsCount +
        titleScrub.redactionsCount +
        (authorScrub?.redactionsCount ?? 0),
      embedding: null,
    };
  });

  // Sort by intent pre-rank before semantic dedupe so higher-signal items win ties
  stage5.sort((a, b) => b.intentPreRank - a.intentPreRank || a.ageDays - b.ageDays);

  // Stage 6: Semantic deduplication via cosine similarity
  const texts = stage5.map((c) => `${c.titleClean}\n${c.excerptClean}`);
  const { vectors, persistable } = await generateEmbeddings(texts, options);

  const stage6: PrefilteredCandidate[] = [];
  const keptVectors: number[][] = [];

  for (let i = 0; i < stage5.length; i += 1) {
    const item = stage5[i]!;
    const vec = vectors[i];
    let isDuplicate = false;

    if (vec && vec.length > 0) {
      for (const keptVec of keptVectors) {
        if (computeCosineSimilarity(vec, keptVec) >= semanticThreshold) {
          isDuplicate = true;
          break;
        }
      }
    }

    if (!isDuplicate) {
      stage6.push({
        ...item,
        embedding: persistable && vec && vec.length === 1536 ? vec : null,
      });
      if (vec && vec.length > 0) {
        keptVectors.push(vec);
      }
    }
  }

  // Stage 7: Intent pre-rank cap at 80 candidates
  const finalCandidates = stage6.slice(0, maxCandidates);

  return {
    candidates: finalCandidates,
    stats: {
      inputCount,
      afterCanonicalDedupe: stage1.length,
      afterDomainBlocklist: stage2.length,
      afterAgeCutoff: stage3.length,
      afterSeoAndBotFilter: stage4.length,
      afterPiiScrub: stage5.length,
      afterSemanticDedupe: stage6.length,
      finalCount: finalCandidates.length,
      usedOpenAiEmbeddings: persistable,
    },
  };
}
