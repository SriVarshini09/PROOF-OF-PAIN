import { createAnthropic } from "@ai-sdk/anthropic";
import { generateObject } from "ai";
import { z } from "zod";
import type { InferredIcp } from "@/db/schema";
import { checkDomainPolicy } from "@/lib/compliance/domainGuard";
import { scrubPii } from "@/lib/compliance/piiScrubber";
import { getEnv } from "@/lib/env";
import type { OutreachTone } from "@/lib/validation/scanSchemas";
import { HAIKU_MODEL_ID } from "./batchScorer";

export const DEFAULT_MAX_DRAFT_LEADS = 15;
const THREAD_FETCH_TIMEOUT_MS = 6_000;
const MAX_REPLIES_IN_CONTEXT = 6;

export type OutreachMode = "public_reply" | "direct_note";

export interface DraftableEvidenceItem {
  id: string;
  source: string;
  canonicalUrl: string;
  authorHandle: string | null;
  authorPublicLink: string | null;
  verifiedQuote: string;
  excerptClean: string;
  budgetTier: string;
  budgetQuote: string | null;
  intentType: string;
  painScore: number;
  leadRank: number;
}

export interface ThreadContextResult {
  fetched: boolean;
  replyCount: number;
  replies: string[];
  summary: string | null;
}

export interface GeneratedOutreachDraft {
  evidenceItemId: string;
  mode: OutreachMode;
  tone: string;
  threadContextSummary: string | null;
  body: string;
  wordCount: number;
  editedByUser: false;
}

export const twoModeDraftSchema = z.object({
  threadContextSummary: z.string().trim().max(400).nullable().optional(),
  publicReply: z.string().trim().min(20).max(1600),
  directNote: z.string().trim().min(20).max(1200).nullable().optional(),
});

export type TwoModeDraftOutput = z.infer<typeof twoModeDraftSchema>;

export type OutreachDraftGeneratorFn = (input: {
  prompt: string;
  allowDirectNote: boolean;
}) => Promise<TwoModeDraftOutput>;

export interface OutreachDraftOptions {
  productName: string;
  icp?: InferredIcp | null;
  tone?: OutreachTone | string;
  modes?: OutreachMode[];
  anthropicApiKey?: string;
  githubToken?: string;
  stackExchangeKey?: string;
  fetchImpl?: typeof fetch;
  generator?: OutreachDraftGeneratorFn;
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

export function hasAllowedPublicAuthorLink(authorPublicLink: string | null | undefined): boolean {
  const trimmed = (authorPublicLink ?? "").trim();
  if (!trimmed || !/^https?:\/\//i.test(trimmed)) {
    return false;
  }
  return checkDomainPolicy(trimmed).allowed;
}

function parseHackerNewsItemId(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (!parsed.hostname.includes("ycombinator.com")) return null;
    const id = parsed.searchParams.get("id");
    return id && /^\d+$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

function parseGitHubTarget(
  url: string
): { owner: string; repo: string; kind: "issues" | "discussions"; number: number } | null {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== "github.com" && parsed.hostname !== "www.github.com") return null;
    const match = parsed.pathname.match(
      /^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/(issues|discussions)\/(\d+)/
    );
    if (!match) return null;
    return {
      owner: match[1]!,
      repo: match[2]!,
      kind: match[3] as "issues" | "discussions",
      number: Number(match[4]),
    };
  } catch {
    return null;
  }
}

function parseStackExchangeTarget(url: string): { site: string; questionId: string } | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
    const match = parsed.pathname.match(/^\/questions\/(\d+)/);
    if (!match) return null;

    if (host === "stackoverflow.com") {
      return { site: "stackoverflow", questionId: match[1]! };
    }
    if (host.endsWith(".stackexchange.com")) {
      const sub = host.replace(/\.stackexchange\.com$/, "");
      return { site: sub, questionId: match[1]! };
    }
    if (host === "serverfault.com" || host === "superuser.com") {
      return { site: host.replace(/\.com$/, ""), questionId: match[1]! };
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchJsonWithTimeout<T>(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit = {}
): Promise<T | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), THREAD_FETCH_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, {
      ...init,
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fetches top existing replies from HN Algolia, GitHub GraphQL/REST, or Stack Exchange
 * so drafts never repeat advice already posted in the thread.
 * Enforces domainGuard and piiScrubber on all fetched content.
 */
export async function fetchThreadContext(
  item: Pick<DraftableEvidenceItem, "source" | "canonicalUrl">,
  options: {
    fetchImpl?: typeof fetch;
    githubToken?: string;
    stackExchangeKey?: string;
  } = {}
): Promise<ThreadContextResult> {
  const policy = checkDomainPolicy(item.canonicalUrl);
  if (!policy.allowed) {
    return { fetched: false, replyCount: 0, replies: [], summary: null };
  }

  const fetchImpl = options.fetchImpl ?? fetch;
  const rawReplies: string[] = [];

  // 1. Hacker News Algolia item children
  const hnId = parseHackerNewsItemId(item.canonicalUrl);
  if (hnId) {
    const data = await fetchJsonWithTimeout<{
      children?: Array<{ author?: string; text?: string | null }>;
    }>(fetchImpl, `https://hn.algolia.com/api/v1/items/${hnId}`);

    if (data?.children) {
      for (const child of data.children.slice(0, MAX_REPLIES_IN_CONTEXT)) {
        if (child.text) {
          const clean = scrubPii(stripHtmlTags(child.text)).cleanText;
          if (clean.length >= 15) {
            rawReplies.push(clean.slice(0, 260));
          }
        }
      }
    }
  }

  // 2. GitHub GraphQL (or REST fallback for public issues)
  const ghTarget = parseGitHubTarget(item.canonicalUrl);
  if (ghTarget) {
    const token = options.githubToken ?? getEnv().GITHUB_TOKEN;
    if (token) {
      const gqlQuery =
        ghTarget.kind === "discussions"
          ? "query($owner: String!, $repo: String!, $number: Int!) { repository(owner: $owner, name: $repo) { discussion(number: $number) { comments(first: 6) { nodes { bodyText } } } } }"
          : "query($owner: String!, $repo: String!, $number: Int!) { repository(owner: $owner, name: $repo) { issue(number: $number) { comments(first: 6) { nodes { bodyText } } } } }";

      const gqlRes = await fetchJsonWithTimeout<{
        data?: {
          repository?: {
            issue?: { comments?: { nodes?: Array<{ bodyText?: string }> } };
            discussion?: { comments?: { nodes?: Array<{ bodyText?: string }> } };
          };
        };
      }>(fetchImpl, "https://api.github.com/graphql", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          "User-Agent": "ProofOfPain/1.0",
        },
        body: JSON.stringify({
          query: gqlQuery,
          variables: { owner: ghTarget.owner, repo: ghTarget.repo, number: ghTarget.number },
        }),
      });

      const nodes =
        ghTarget.kind === "discussions"
          ? gqlRes?.data?.repository?.discussion?.comments?.nodes
          : gqlRes?.data?.repository?.issue?.comments?.nodes;

      for (const node of (nodes ?? []).slice(0, MAX_REPLIES_IN_CONTEXT)) {
        if (node.bodyText) {
          const clean = scrubPii(node.bodyText.replace(/\s+/g, " ").trim()).cleanText;
          if (clean.length >= 15) {
            rawReplies.push(clean.slice(0, 260));
          }
        }
      }
    } else if (ghTarget.kind === "issues") {
      const restComments = await fetchJsonWithTimeout<Array<{ body?: string }>>(
        fetchImpl,
        `https://api.github.com/repos/${ghTarget.owner}/${ghTarget.repo}/issues/${ghTarget.number}/comments?per_page=6`,
        { headers: { "User-Agent": "ProofOfPain/1.0" } }
      );
      for (const c of (restComments ?? []).slice(0, MAX_REPLIES_IN_CONTEXT)) {
        if (c.body) {
          const clean = scrubPii(c.body.replace(/\s+/g, " ").trim()).cleanText;
          if (clean.length >= 15) {
            rawReplies.push(clean.slice(0, 260));
          }
        }
      }
    }
  }

  // 3. Stack Exchange answers
  const seTarget = parseStackExchangeTarget(item.canonicalUrl);
  if (seTarget) {
    const seKey = options.stackExchangeKey ?? getEnv().STACK_EXCHANGE_KEY;
    const params = new URLSearchParams({
      order: "desc",
      sort: "votes",
      site: seTarget.site,
      filter: "withbody",
      pagesize: String(MAX_REPLIES_IN_CONTEXT),
    });
    if (seKey) {
      params.set("key", seKey);
    }

    const seData = await fetchJsonWithTimeout<{
      items?: Array<{ body?: string; score?: number }>;
    }>(
      fetchImpl,
      `https://api.stackexchange.com/2.3/questions/${seTarget.questionId}/answers?${params.toString()}`
    );

    for (const ans of (seData?.items ?? []).slice(0, MAX_REPLIES_IN_CONTEXT)) {
      if (ans.body) {
        const clean = scrubPii(stripHtmlTags(ans.body)).cleanText;
        if (clean.length >= 15) {
          rawReplies.push(clean.slice(0, 260));
        }
      }
    }
  }

  if (rawReplies.length === 0) {
    return {
      fetched: Boolean(hnId || ghTarget || seTarget),
      replyCount: 0,
      replies: [],
      summary: null,
    };
  }

  const joined = rawReplies
    .slice(0, 3)
    .map((r, idx) => `Reply ${idx + 1}: ${r.slice(0, 110)}`)
    .join(" | ");
  const summary = scrubPii(
    `${rawReplies.length} existing repl${rawReplies.length === 1 ? "y" : "ies"} reviewed: ${joined}`
  ).cleanText.slice(0, 380);

  return {
    fetched: true,
    replyCount: rawReplies.length,
    replies: rawReplies,
    summary,
  };
}

function buildDraftPrompt(
  item: DraftableEvidenceItem,
  threadContext: ThreadContextResult,
  options: OutreachDraftOptions,
  allowDirectNote: boolean
): string {
  const tone = options.tone ?? options.icp?.outreachTone ?? "helpful_direct";
  const repliesSection =
    threadContext.replies.length > 0
      ? threadContext.replies.map((r, i) => `[${i + 1}] ${r}`).join("\n")
      : "No existing replies fetched.";

  return [
    `You are drafting thread-safe outreach for the founder of "${options.productName}" (tone: ${tone}).`,
    `Source venue: ${item.source} | Intent: ${item.intentType} | Budget tier: ${item.budgetTier}`,
    `Author handle: ${item.authorHandle ?? "unknown"}`,
    `Verified buyer quote: "${item.verifiedQuote}"`,
    `Excerpt context: ${item.excerptClean.slice(0, 1000)}`,
    "",
    "EXISTING THREAD REPLIES (DO NOT REPEAT THESE SUGGESTIONS):",
    repliesSection,
    "",
    "STRICT RULES:",
    "1. publicReply (Public Helpful Reply — ZERO PITCH): Write a concise (60-120 words), genuinely helpful technical or operational reply that adds new value not already covered in existing replies. NEVER mention the product name, NEVER drop links, NEVER pitch.",
    allowDirectNote
      ? "2. directNote (Warm Direct Note — public bio link only): Write a short (50-95 words), respectful 1:1 note referencing their exact quote and offering a brief peer conversation or workaround comparison. Never sound like a cold sequence."
      : "2. directNote: MUST be null because the author has no public bio/website link.",
    "3. Include zero personal emails, phone numbers, or fabricated claims.",
  ].join("\n");
}

function buildHeuristicDraft(
  item: DraftableEvidenceItem,
  threadContext: ThreadContextResult,
  options: OutreachDraftOptions,
  allowDirectNote: boolean
): TwoModeDraftOutput {
  const snippet = item.verifiedQuote.slice(0, 110);
  const replyNote =
    threadContext.replyCount > 0
      ? "Building on the replies already in this thread, one angle that tends to get overlooked is isolating the bottleneck step before committing to a full migration."
      : "One practical way to de-risk this without a full rewrite is to benchmark the failing step in isolation first.";

  const publicReply = [
    `We ran into a very similar failure mode around "${snippet}".`,
    replyNote,
    "Specifically, logging latency/cost per workflow step for 48 hours usually reveals whether a lightweight wrapper fixes 80% of the pain or if the underlying tool's limits are the real blocker. Happy to share the checklist we used if useful.",
  ].join(" ");

  const directNote = allowDirectNote
    ? [
        `Hi${item.authorHandle ? ` ${item.authorHandle}` : ""}, saw your public post mentioning "${snippet}".`,
        `We're building ${options.productName} specifically around that workflow bottleneck and talking to teams comparing alternatives right now.`,
        "No pitch — if you'd like to swap notes on what worked (and what broke) for teams switching off the incumbent, I'd love to share what we've seen.",
      ].join(" ")
    : null;

  return {
    threadContextSummary: threadContext.summary,
    publicReply,
    directNote,
  };
}

export async function generateDraftsForEvidence(
  item: DraftableEvidenceItem,
  options: OutreachDraftOptions
): Promise<GeneratedOutreachDraft[]> {
  const tone = options.tone ?? options.icp?.outreachTone ?? "helpful_direct";
  const allowDirectNote = hasAllowedPublicAuthorLink(item.authorPublicLink);
  const requestedModes =
    options.modes ?? (allowDirectNote ? ["public_reply", "direct_note"] : ["public_reply"]);

  const threadContext = await fetchThreadContext(item, {
    fetchImpl: options.fetchImpl,
    githubToken: options.githubToken,
    stackExchangeKey: options.stackExchangeKey,
  });

  const prompt = buildDraftPrompt(item, threadContext, options, allowDirectNote);

  let rawOutput: TwoModeDraftOutput;
  if (options.generator) {
    rawOutput = twoModeDraftSchema.parse(await options.generator({ prompt, allowDirectNote }));
  } else {
    const apiKey = options.anthropicApiKey ?? getEnv().ANTHROPIC_API_KEY;
    if (!apiKey) {
      rawOutput = buildHeuristicDraft(item, threadContext, options, allowDirectNote);
    } else {
      const anthropic = createAnthropic({ apiKey });
      const { object } = await generateObject({
        model: anthropic(HAIKU_MODEL_ID),
        schema: twoModeDraftSchema,
        prompt,
        temperature: 0.3,
      });
      rawOutput = twoModeDraftSchema.parse(object);
    }
  }

  const contextSummary = rawOutput.threadContextSummary ?? threadContext.summary;
  const cleanSummary = contextSummary ? scrubPii(contextSummary).cleanText : null;
  const drafts: GeneratedOutreachDraft[] = [];

  if (requestedModes.includes("public_reply")) {
    const cleanPublicBody = scrubPii(rawOutput.publicReply).cleanText;
    drafts.push({
      evidenceItemId: item.id,
      mode: "public_reply",
      tone,
      threadContextSummary: cleanSummary,
      body: cleanPublicBody,
      wordCount: countWords(cleanPublicBody),
      editedByUser: false,
    });
  }

  // Strictly enforce: direct_note is ONLY generated when author_public_link exists and passes domain policy
  if (allowDirectNote && requestedModes.includes("direct_note") && rawOutput.directNote) {
    const cleanDirectBody = scrubPii(rawOutput.directNote).cleanText;
    drafts.push({
      evidenceItemId: item.id,
      mode: "direct_note",
      tone,
      threadContextSummary: cleanSummary,
      body: cleanDirectBody,
      wordCount: countWords(cleanDirectBody),
      editedByUser: false,
    });
  }

  return drafts;
}

export async function generateOutreachDraftsForScan(
  items: DraftableEvidenceItem[],
  options: OutreachDraftOptions & { maxLeads?: number }
): Promise<GeneratedOutreachDraft[]> {
  const maxLeads = options.maxLeads ?? DEFAULT_MAX_DRAFT_LEADS;
  const topLeads = [...items]
    .sort((a, b) => b.leadRank - a.leadRank || b.painScore - a.painScore)
    .slice(0, maxLeads);

  if (topLeads.length === 0) {
    return [];
  }

  const allDrafts: GeneratedOutreachDraft[] = [];
  const batchSize = 5;
  for (let i = 0; i < topLeads.length; i += batchSize) {
    const slice = topLeads.slice(i, i + batchSize);
    const settled = await Promise.allSettled(
      slice.map((lead) => generateDraftsForEvidence(lead, options))
    );
    for (const res of settled) {
      if (res.status === "fulfilled") {
        allDrafts.push(...res.value);
      }
    }
  }

  return allDrafts;
}
