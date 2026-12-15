import { createAnthropic } from "@ai-sdk/anthropic";
import { generateObject } from "ai";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import type { BudgetTier } from "@/lib/scoring/leadRank";
import { HAIKU_MODEL_ID } from "./batchScorer";
import { buildLocalTextVector, computeCosineSimilarity } from "./prefilter";

export const MIN_CLUSTER_PAIN_SCORE = 3;
export const DEFAULT_OPENAI_CLUSTER_THRESHOLD = 0.72;
export const DEFAULT_LOCAL_CLUSTER_THRESHOLD = 0.25;
export const DEFAULT_MAX_CLUSTERS = 6;

export interface ClusterableEvidenceItem {
  id: string;
  verifiedQuote: string;
  excerptClean: string;
  painScore: number;
  budgetTier: BudgetTier;
  leadRank: number;
  embedding?: number[] | null;
}

export interface PainClusterResult {
  label: string;
  summary: string;
  evidenceIds: string[];
  fundedRatio: number;
}

export const clusterLabelItemSchema = z.object({
  clusterIndex: z.number().int().min(0),
  label: z.string().trim().min(2).max(80),
  summary: z.string().trim().min(10).max(320),
});

export const clusterLabelsResponseSchema = z.object({
  clusters: z.array(clusterLabelItemSchema),
});

export type ClusterLabelItem = z.infer<typeof clusterLabelItemSchema>;

export type ClusterLabelerFn = (
  groups: ClusterableEvidenceItem[][],
  productName: string
) => Promise<ClusterLabelItem[]>;

export interface ClusterPainThemesOptions {
  productName: string;
  similarityThreshold?: number;
  maxClusters?: number;
  anthropicApiKey?: string;
  labeler?: ClusterLabelerFn;
}

export function computeFundedRatio(items: ReadonlyArray<{ budgetTier: BudgetTier }>): number {
  if (items.length === 0) {
    return 0;
  }
  const funded = items.filter((item) => item.budgetTier !== "none").length;
  return Math.round((funded / items.length) * 1000) / 1000;
}

function addVectors(target: number[], addition: readonly number[]): void {
  for (let i = 0; i < target.length; i += 1) {
    target[i] = (target[i] ?? 0) + (addition[i] ?? 0);
  }
}

function normalizeVector(vec: readonly number[]): number[] {
  let normSq = 0;
  for (let i = 0; i < vec.length; i += 1) {
    const v = vec[i] ?? 0;
    normSq += v * v;
  }
  const mag = Math.sqrt(normSq);
  if (mag === 0) {
    return vec.slice();
  }
  return vec.map((v) => v / mag);
}

/**
 * Deterministic centroid-based cosine clustering over verified evidence items.
 * Uses persisted pgvector embeddings when all items share consistent dimensions,
 * falling back to deterministic local TF-hashed vectors otherwise.
 */
export function groupEvidenceByCosine(
  items: ClusterableEvidenceItem[],
  options: { similarityThreshold?: number; maxClusters?: number } = {}
): ClusterableEvidenceItem[][] {
  const eligible = items
    .filter((item) => item.painScore >= MIN_CLUSTER_PAIN_SCORE)
    .sort((a, b) => b.leadRank - a.leadRank || b.painScore - a.painScore);

  if (eligible.length === 0) {
    return [];
  }

  const maxClusters = options.maxClusters ?? DEFAULT_MAX_CLUSTERS;
  const firstDim = eligible[0]?.embedding?.length ?? 0;
  const usePersistedEmbeddings =
    firstDim > 0 && eligible.every((item) => item.embedding && item.embedding.length === firstDim);

  const threshold =
    options.similarityThreshold ??
    (usePersistedEmbeddings ? DEFAULT_OPENAI_CLUSTER_THRESHOLD : DEFAULT_LOCAL_CLUSTER_THRESHOLD);

  const vectors = eligible.map((item) =>
    usePersistedEmbeddings && item.embedding
      ? normalizeVector(item.embedding)
      : buildLocalTextVector(`${item.verifiedQuote} ${item.excerptClean}`)
  );

  interface InternalCluster {
    items: ClusterableEvidenceItem[];
    sumVec: number[];
    centroid: number[];
  }

  const clusters: InternalCluster[] = [];

  for (let i = 0; i < eligible.length; i += 1) {
    const item = eligible[i]!;
    const vec = vectors[i]!;

    let bestClusterIdx = -1;
    let bestSim = -1;

    for (let c = 0; c < clusters.length; c += 1) {
      const sim = computeCosineSimilarity(vec, clusters[c]!.centroid);
      if (sim > bestSim) {
        bestSim = sim;
        bestClusterIdx = c;
      }
    }

    if (bestClusterIdx !== -1 && (bestSim >= threshold || clusters.length >= maxClusters)) {
      const target = clusters[bestClusterIdx]!;
      target.items.push(item);
      addVectors(target.sumVec, vec);
      target.centroid = normalizeVector(target.sumVec);
    } else {
      clusters.push({
        items: [item],
        sumVec: vec.slice(),
        centroid: vec.slice(),
      });
    }
  }

  return clusters
    .map((c) => c.items)
    .sort((a, b) => b.length - a.length || (b[0]?.leadRank ?? 0) - (a[0]?.leadRank ?? 0));
}

function buildHeuristicClusterLabels(groups: ClusterableEvidenceItem[][]): ClusterLabelItem[] {
  const stopWords = new Set([
    "the",
    "and",
    "for",
    "that",
    "this",
    "with",
    "from",
    "have",
    "our",
    "are",
    "was",
    "were",
    "but",
    "not",
    "you",
    "they",
    "their",
    "about",
    "into",
    "just",
    "very",
    "more",
    "some",
    "been",
    "being",
    "when",
    "what",
    "which",
  ]);

  return groups.map((group, idx) => {
    const freq = new Map<string, number>();
    for (const item of group) {
      const words = item.verifiedQuote
        .toLowerCase()
        .replace(/[^a-z0-9\s]+/g, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !stopWords.has(w));
      for (const word of words) {
        freq.set(word, (freq.get(word) ?? 0) + 1);
      }
    }

    const topWords = Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([word]) => word.charAt(0).toUpperCase() + word.slice(1));

    const label = topWords.length >= 2 ? topWords.join(" & ") : `Pain Theme ${idx + 1}`;
    const leadQuote = group[0]?.verifiedQuote.slice(0, 140) ?? "";
    const fundedPct = Math.round(computeFundedRatio(group) * 100);
    const summary = `${group.length} verified buyer signal${group.length === 1 ? "" : "s"} (${fundedPct}% with budget proof). Representative pain: "${leadQuote}"`;

    return {
      clusterIndex: idx,
      label,
      summary: summary.slice(0, 320),
    };
  });
}

async function labelClustersWithHaiku(
  groups: ClusterableEvidenceItem[][],
  productName: string,
  anthropicApiKey?: string
): Promise<ClusterLabelItem[]> {
  const apiKey = anthropicApiKey ?? getEnv().ANTHROPIC_API_KEY;
  if (!apiKey) {
    return buildHeuristicClusterLabels(groups);
  }

  const clusterBlocks = groups
    .map((group, idx) => {
      const sampleQuotes = group
        .slice(0, 6)
        .map(
          (item) => `- [pain=${item.painScore}, budget=${item.budgetTier}] "${item.verifiedQuote}"`
        )
        .join("\n");
      return `CLUSTER ${idx} (${group.length} items):\n${sampleQuotes}`;
    })
    .join("\n\n");

  const prompt = [
    `You are naming semantic pain theme clusters for "${productName}" from verified buyer quotes.`,
    "For each cluster index, output:",
    "1. label: a crisp 3-6 word theme name in plain buyer language (no marketing jargon).",
    "2. summary: 1-2 concise sentences summarizing the concrete operational pain and commercial urgency.",
    "",
    clusterBlocks,
  ].join("\n");

  const anthropic = createAnthropic({ apiKey });
  const { object } = await generateObject({
    model: anthropic(HAIKU_MODEL_ID),
    schema: clusterLabelsResponseSchema,
    prompt,
    temperature: 0.2,
  });

  return object.clusters;
}

export async function clusterPainThemes(
  items: ClusterableEvidenceItem[],
  options: ClusterPainThemesOptions
): Promise<PainClusterResult[]> {
  const groups = groupEvidenceByCosine(items, {
    similarityThreshold: options.similarityThreshold,
    maxClusters: options.maxClusters,
  });

  if (groups.length === 0) {
    return [];
  }

  const rawLabels = options.labeler
    ? await options.labeler(groups, options.productName)
    : await labelClustersWithHaiku(groups, options.productName, options.anthropicApiKey);

  const fallbackLabels = buildHeuristicClusterLabels(groups);
  const byIndex = new Map<number, ClusterLabelItem>();
  for (const entry of rawLabels) {
    byIndex.set(entry.clusterIndex, entry);
  }

  return groups.map((group, idx) => {
    const labeled = byIndex.get(idx) ?? fallbackLabels[idx]!;
    return {
      label: labeled.label,
      summary: labeled.summary,
      evidenceIds: group.map((item) => item.id),
      fundedRatio: computeFundedRatio(group),
    };
  });
}
