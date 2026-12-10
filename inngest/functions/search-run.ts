import type { SupabaseClient } from "@supabase/supabase-js";
import {
  generateMessageDrafts,
  selectTopStrongForDrafts,
} from "@/lib/ai/drafts";
import { scoreCandidates } from "@/lib/ai/score";
import { createAdminClient } from "@/lib/db/admin";
import type { ProblemStatementRow, ResultRow, Verdict } from "@/lib/db/types";
import {
  getEnabledFetchers,
  type Candidate,
  type Fetcher,
} from "@/lib/fetchers";
import { computeVerdict } from "@/lib/verdict";
import { inngest } from "../client";

type DraftableResultRow = Pick<
  ResultRow,
  | "id"
  | "source"
  | "author_name"
  | "company_name"
  | "posted_at"
  | "title"
  | "quote"
  | "is_match"
  | "pain_score"
  | "reason"
>;

export interface SearchRunEventData {
  searchId: string;
}

export interface SearchPipelineDeps {
  supabaseAdmin?: SupabaseClient;
  getFetchers?: () => Fetcher[];
  scoreCandidates?: typeof scoreCandidates;
  generateMessageDrafts?: typeof generateMessageDrafts;
  now?: () => Date;
  logger?: Pick<Console, "info" | "warn" | "error">;
  sinceDays?: number;
}

export interface SearchPipelineResult {
  searchId: string;
  status: "done";
  verdict: Verdict;
  strongCount: number;
  candidateCount: number;
  scoredCount: number;
}

const DEFAULT_SINCE_DAYS = 365;
const UPSERT_CHUNK_SIZE = 100;
export const MAX_CANDIDATES_TO_SCORE = 60;

export function collectUniquePhrases(
  statements: ReadonlyArray<Pick<ProblemStatementRow, "search_phrases">>
): string[] {
  const seen = new Set<string>();
  const phrases: string[] = [];

  for (const statement of statements) {
    if (!Array.isArray(statement.search_phrases)) {
      continue;
    }
    for (const raw of statement.search_phrases) {
      if (typeof raw !== "string") {
        continue;
      }
      const trimmed = raw.trim();
      if (trimmed.length === 0) {
        continue;
      }
      const key = trimmed.toLowerCase();
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      phrases.push(trimmed);
    }
  }

  return phrases;
}

export function dedupeCandidatesByUrl(
  candidates: ReadonlyArray<Candidate>
): Candidate[] {
  const seen = new Set<string>();
  const unique: Candidate[] = [];

  for (const candidate of candidates) {
    const trimmedUrl = candidate.url.trim();
    if (trimmedUrl.length === 0 || seen.has(trimmedUrl)) {
      continue;
    }
    seen.add(trimmedUrl);
    unique.push({
      ...candidate,
      url: trimmedUrl,
    });
  }

  return unique;
}

export function selectCandidatesForScoring(
  candidates: ReadonlyArray<Candidate>,
  maxCount: number = MAX_CANDIDATES_TO_SCORE
): Candidate[] {
  if (candidates.length <= maxCount) {
    return [...candidates];
  }

  return candidates
    .map((candidate, index) => {
      const parsedMs = candidate.postedAt ? Date.parse(candidate.postedAt) : Number.NaN;
      return {
        candidate,
        index,
        timestampMs: Number.isFinite(parsedMs) ? parsedMs : -Infinity,
      };
    })
    .sort((a, b) => b.timestampMs - a.timestampMs || a.index - b.index)
    .slice(0, maxCount)
    .map((entry) => entry.candidate);
}

async function markSearchFailed(
  supabase: SupabaseClient,
  searchId: string,
  logger: Pick<Console, "info" | "warn" | "error">
): Promise<void> {
  try {
    const { error } = await supabase
      .from("searches")
      .update({ status: "failed" })
      .eq("id", searchId);

    if (error) {
      logger.error(
        `[search-run] Failed to mark search ${searchId} as failed:`,
        error
      );
    }
  } catch (err) {
    logger.error(
      `[search-run] Exception while marking search ${searchId} as failed:`,
      err
    );
  }
}

export async function runSearchPipeline(
  searchId: string,
  deps: SearchPipelineDeps = {}
): Promise<SearchPipelineResult> {
  const supabase = deps.supabaseAdmin ?? createAdminClient();
  const getFetchers = deps.getFetchers ?? (() => getEnabledFetchers());
  const scoreFn = deps.scoreCandidates ?? scoreCandidates;
  const generateDraftsFn = deps.generateMessageDrafts ?? generateMessageDrafts;
  const now = deps.now ?? (() => new Date());
  const logger = deps.logger ?? console;
  const sinceDays = deps.sinceDays ?? DEFAULT_SINCE_DAYS;

  try {
    const { data: search, error: searchError } = await supabase
      .from("searches")
      .select("id, status, product_text")
      .eq("id", searchId)
      .maybeSingle();

    if (searchError) {
      throw new Error(`Failed to load search ${searchId}: ${searchError.message}`);
    }

    if (!search) {
      throw new Error(`Search ${searchId} not found`);
    }

    const { data: statementRows, error: statementsError } = await supabase
      .from("problem_statements")
      .select("id, text, search_phrases")
      .eq("search_id", searchId)
      .eq("approved", true)
      .order("created_at", { ascending: true });

    if (statementsError) {
      throw new Error(
        `Failed to load problem statements for ${searchId}: ${statementsError.message}`
      );
    }

    const approvedStatements = (statementRows ?? []) as Array<
      Pick<ProblemStatementRow, "id" | "text" | "search_phrases">
    >;

    const phrases = collectUniquePhrases(approvedStatements);
    const enabledFetchers = getFetchers();

    const rawCandidates: Candidate[] = [];
    if (phrases.length > 0 && enabledFetchers.length > 0) {
      const settled = await Promise.allSettled(
        enabledFetchers.map((fetcher) => fetcher.search(phrases, sinceDays))
      );

      settled.forEach((outcome, index) => {
        const source = enabledFetchers[index]?.source ?? "unknown";
        if (outcome.status === "fulfilled") {
          rawCandidates.push(...outcome.value);
        } else {
          logger.error(
            `[search-run] Fetcher "${source}" failed for search ${searchId}:`,
            outcome.reason
          );
        }
      });
    }

    const dedupedCandidates = dedupeCandidatesByUrl(rawCandidates);
    const candidatesToScore = selectCandidatesForScoring(dedupedCandidates);

    const scoredResults =
      candidatesToScore.length > 0 && approvedStatements.length > 0
        ? await scoreFn({
            problemStatements: approvedStatements.map((ps) => ({
              id: ps.id,
              text: ps.text,
            })),
            candidates: candidatesToScore,
          })
        : [];

    if (scoredResults.length > 0) {
      const rows = scoredResults.map((item) => ({
        search_id: searchId,
        problem_statement_id: item.problem_statement_id,
        source: item.candidate.source,
        url: item.candidate.url,
        author_name: item.candidate.authorName,
        author_profile_url: item.candidate.authorProfileUrl,
        posted_at: item.candidate.postedAt,
        title: item.candidate.title,
        quote: item.quote,
        is_match: item.is_match,
        pain_score: item.pain_score,
        who: item.who,
        company_name: item.company_name,
        reason: item.reason,
      }));

      for (let i = 0; i < rows.length; i += UPSERT_CHUNK_SIZE) {
        const chunk = rows.slice(i, i + UPSERT_CHUNK_SIZE);
        const { error: upsertError } = await supabase
          .from("results")
          .upsert(chunk, { onConflict: "search_id,url" });

        if (upsertError) {
          throw new Error(
            `Failed to persist scored results for ${searchId}: ${upsertError.message}`
          );
        }
      }
    }

    const currentNow = now();
    const { verdict, strongCount } = computeVerdict(
      scoredResults.map((item) => ({
        is_match: item.is_match,
        pain_score: item.pain_score,
        posted_at: item.candidate.postedAt,
      })),
      currentNow
    );

    const productText =
      typeof search.product_text === "string" ? search.product_text : "";

    if (scoredResults.length > 0 && productText.trim().length > 0) {
      try {
        const { data: savedResults, error: loadResultsError } = await supabase
          .from("results")
          .select(
            "id, source, author_name, company_name, posted_at, title, quote, is_match, pain_score, reason"
          )
          .eq("search_id", searchId);

        if (loadResultsError) {
          logger.error(
            `[search-run] Failed to load saved results for drafts (${searchId}):`,
            loadResultsError
          );
        } else {
          const topStrong = selectTopStrongForDrafts(
            (savedResults ?? []) as DraftableResultRow[],
            currentNow
          );

          if (topStrong.length > 0) {
            const drafts = await generateDraftsFn({
              productText,
              results: topStrong.map((row) => ({
                id: row.id,
                authorName: row.author_name,
                companyName: row.company_name,
                source: row.source,
                quote: row.quote ?? row.title ?? "",
                title: row.title,
                reason: row.reason,
              })),
            });

            if (drafts.length > 0) {
              const nowIso = currentNow.toISOString();
              const { error: draftsUpsertError } = await supabase
                .from("drafts")
                .upsert(
                  drafts.map((draft) => ({
                    result_id: draft.resultId,
                    message: draft.message,
                    updated_at: nowIso,
                  })),
                  { onConflict: "result_id" }
                );

              if (draftsUpsertError) {
                logger.error(
                  `[search-run] Failed to persist drafts for ${searchId}:`,
                  draftsUpsertError
                );
              }
            }
          }
        }
      } catch (draftError) {
        logger.error(
          `[search-run] Draft generation failed for search ${searchId}:`,
          draftError
        );
      }
    }

    const { error: updateError } = await supabase
      .from("searches")
      .update({
        verdict,
        strong_count: strongCount,
        status: "done",
      })
      .eq("id", searchId);

    if (updateError) {
      throw new Error(
        `Failed to update search ${searchId} verdict: ${updateError.message}`
      );
    }

    return {
      searchId,
      status: "done",
      verdict,
      strongCount,
      candidateCount: dedupedCandidates.length,
      scoredCount: scoredResults.length,
    };
  } catch (error) {
    logger.error(`[search-run] Pipeline failed for search ${searchId}:`, error);
    await markSearchFailed(supabase, searchId, logger);
    throw error;
  }
}

export const searchRun = inngest.createFunction(
  {
    id: "search-run",
    triggers: { event: "search/run" },
  },
  async ({ event, step }) => {
    const data = event.data as SearchRunEventData;
    return step.run("run-search-pipeline", () => runSearchPipeline(data.searchId));
  }
);
