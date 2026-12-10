import type { SupabaseClient } from "@supabase/supabase-js";
import { scoreCandidates } from "@/lib/ai/score";
import { createAdminClient } from "@/lib/db/admin";
import type { ProblemStatementRow, ResultRow, Verdict } from "@/lib/db/types";
import {
  getEnabledFetchers,
  type Candidate,
  type Fetcher,
} from "@/lib/fetchers";
import { computeVerdict, isStrongResult } from "@/lib/verdict";
import { inngest } from "../client";
import { collectUniquePhrases, dedupeCandidatesByUrl } from "./search-run";

export const WEEKLY_ALERT_SINCE_DAYS = 7;

export interface WeeklyAlertDeps {
  supabaseAdmin?: SupabaseClient;
  getFetchers?: () => Fetcher[];
  scoreCandidates?: typeof scoreCandidates;
  now?: () => Date;
  logger?: Pick<Console, "info" | "warn" | "error">;
}

export interface WeeklyAlertSummary {
  searchId: string;
  newCandidatesFound: number;
  newStrongCount: number;
  totalStrongCount: number;
  verdict: Verdict;
}

export function filterNetNewCandidates(
  candidates: ReadonlyArray<Candidate>,
  existingUrls: ReadonlySet<string>
): Candidate[] {
  const unique = dedupeCandidatesByUrl(candidates);
  return unique.filter((c) => !existingUrls.has(c.url));
}

export async function runWeeklyAlertForSearch(
  searchId: string,
  deps: WeeklyAlertDeps = {}
): Promise<WeeklyAlertSummary> {
  const supabase = deps.supabaseAdmin ?? createAdminClient();
  const getFetchers = deps.getFetchers ?? getEnabledFetchers;
  const runScore = deps.scoreCandidates ?? scoreCandidates;
  const now = deps.now ?? (() => new Date());
  const logger = deps.logger ?? console;

  const { data: statementsData, error: statementsError } = await supabase
    .from("problem_statements")
    .select("id, text, search_phrases")
    .eq("search_id", searchId)
    .eq("approved", true);

  if (statementsError) {
    throw new Error(`Failed to load statements for ${searchId}: ${statementsError.message}`);
  }

  const statements = (statementsData ?? []) as Array<
    Pick<ProblemStatementRow, "id" | "text" | "search_phrases">
  >;
  const phrases = collectUniquePhrases(statements);

  const { data: existingResultsData, error: existingError } = await supabase
    .from("results")
    .select("url, is_match, pain_score, posted_at")
    .eq("search_id", searchId);

  if (existingError) {
    throw new Error(`Failed to load existing results for ${searchId}: ${existingError.message}`);
  }

  const existingResults = (existingResultsData ?? []) as Array<
    Pick<ResultRow, "url" | "is_match" | "pain_score" | "posted_at">
  >;
  const existingUrlSet = new Set(existingResults.map((r) => r.url));

  const fetchers = getFetchers();
  const fetchedArrays = await Promise.all(
    fetchers.map(async (fetcher) => {
      if (phrases.length === 0) return [] as Candidate[];
      try {
        return await fetcher.search(phrases, WEEKLY_ALERT_SINCE_DAYS);
      } catch (err) {
        logger.warn(`[weekly-alerts] Fetcher ${fetcher.source} failed for ${searchId}:`, err);
        return [] as Candidate[];
      }
    })
  );

  const netNewCandidates = filterNetNewCandidates(
    fetchedArrays.flat(),
    existingUrlSet
  );

  const nowDate = now();
  let newStrongCount = 0;
  const newlyScored: Array<Pick<ResultRow, "is_match" | "pain_score" | "posted_at">> = [];

  if (netNewCandidates.length > 0 && statements.length > 0) {
    const scored = await runScore({
      problemStatements: statements.map((s) => ({ id: s.id, text: s.text })),
      candidates: netNewCandidates,
    });

    const rowsToInsert = scored.map((item) => {
      const strong = isStrongResult(
        {
          is_match: item.is_match,
          pain_score: item.pain_score,
          posted_at: item.candidate.postedAt,
        },
        nowDate
      );
      if (strong) {
        newStrongCount += 1;
      }
      newlyScored.push({
        is_match: item.is_match,
        pain_score: item.pain_score,
        posted_at: item.candidate.postedAt,
      });

      return {
        search_id: searchId,
        problem_statement_id: item.problem_statement_id ?? statements[0]?.id ?? null,
        source: item.candidate.source,
        url: item.candidate.url,
        author_name: item.candidate.authorName,
        author_profile_url: item.candidate.authorProfileUrl,
        posted_at: item.candidate.postedAt,
        title: item.candidate.title,
        quote: item.quote || null,
        is_match: item.is_match,
        pain_score: item.pain_score,
        who: item.who,
        company_name: item.company_name,
        reason: item.reason || null,
      };
    });

    if (rowsToInsert.length > 0) {
      const { error: upsertError } = await supabase
        .from("results")
        .upsert(rowsToInsert, { onConflict: "search_id,url" });

      if (upsertError) {
        throw new Error(`Failed to save weekly alert results: ${upsertError.message}`);
      }
    }
  }

  const allResults = [...existingResults, ...newlyScored];
  const { verdict, strongCount } = computeVerdict(allResults, nowDate);

  const { error: updateError } = await supabase
    .from("searches")
    .update({
      verdict,
      strong_count: strongCount,
      last_alert_checked_at: nowDate.toISOString(),
      last_alert_new_count: newStrongCount,
    })
    .eq("id", searchId);

  if (updateError) {
    throw new Error(`Failed to update search alert metadata: ${updateError.message}`);
  }

  return {
    searchId,
    newCandidatesFound: netNewCandidates.length,
    newStrongCount,
    totalStrongCount: strongCount,
    verdict,
  };
}

export const weeklyAlertsJob = inngest.createFunction(
  {
    id: "weekly-pain-alerts",
    triggers: { cron: "0 9 * * 1" },
  },
  async ({ step }) => {
    const searchIds = await step.run("load-enabled-alerts", async () => {
      const supabase = createAdminClient();
      const { data, error } = await supabase
        .from("searches")
        .select("id")
        .eq("weekly_alert_enabled", true)
        .eq("status", "done");

      if (error) {
        throw new Error(`Failed to list weekly alerts: ${error.message}`);
      }
      return ((data ?? []) as Array<{ id: string }>).map((row) => row.id);
    });

    const summaries: WeeklyAlertSummary[] = [];
    for (const searchId of searchIds) {
      const summary = await step.run(`check-alert-${searchId}`, async () =>
        runWeeklyAlertForSearch(searchId)
      );
      summaries.push(summary);
    }

    return { checked: summaries.length, summaries };
  }
);
