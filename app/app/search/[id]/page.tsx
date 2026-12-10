import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import type { TrackerControlsEntry } from "@/components/tracker-controls";
import {
  createServerSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/db/server";
import type {
  DraftRow,
  ProblemStatementRow,
  SearchRow,
  TrackerRow,
  Verdict,
} from "@/lib/db/types";
import {
  formatShortDate,
  sliceVisibleResults,
  sortMatchingResults,
  STATUS_LABELS,
} from "@/lib/search-results";
import {
  SearchResultsView,
  type SearchResultItem,
} from "./search-results-view";
import { SearchRunningPoller } from "./search-running-poller";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export default async function SearchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  if (!isSupabaseConfigured()) {
    redirect("/login");
  }

  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) {
    notFound();
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: searchData } = await supabase
    .from("searches")
    .select(
      "id, user_id, product_text, product_url, status, verdict, strong_count, unlocked, weekly_alert_enabled, last_alert_checked_at, last_alert_new_count, voice_sample, share_token, created_at"
    )
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  const search = searchData as SearchRow | null;
  if (!search) {
    notFound();
  }

  if (search.status === "draft") {
    redirect(`/app/search/${search.id}/problems`);
  }

  const formattedDate = formatShortDate(search.created_at);

  if (search.status === "running") {
    const { data: statementsData } = await supabase
      .from("problem_statements")
      .select("id, text, search_phrases")
      .eq("search_id", search.id)
      .eq("approved", true)
      .order("created_at", { ascending: true });

    const statements = (statementsData ?? []) as Array<
      Pick<ProblemStatementRow, "id" | "text" | "search_phrases">
    >;

    return (
      <section className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              href="/app"
              className="text-sm font-medium text-gray-500 hover:text-gray-900"
            >
              &larr; Back to searches
            </Link>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-gray-900">
              Searching for proof
            </h1>
          </div>
          <span className="rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-medium text-amber-900">
            {STATUS_LABELS[search.status]}
          </span>
        </div>

        <SearchRunningPoller searchId={search.id} />

        <div className="rounded-xl border border-gray-200 bg-white p-5 space-y-2">
          <h2 className="text-xs font-medium uppercase tracking-wide text-gray-500">
            Product description
          </h2>
          <p className="text-sm text-gray-800">{search.product_text}</p>
        </div>

        {statements.length > 0 ? (
          <div className="space-y-3">
            <h2 className="text-sm font-medium text-gray-700">
              Problem statements being checked
            </h2>
            <ul className="space-y-2">
              {statements.map((statement) => (
                <li
                  key={statement.id}
                  className="rounded-lg border border-gray-200 bg-white p-4"
                >
                  <p className="text-sm font-medium text-gray-900">
                    {statement.text}
                  </p>
                  {statement.search_phrases.length > 0 ? (
                    <p className="mt-1.5 text-xs text-gray-500">
                      {statement.search_phrases.join(" · ")}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </section>
    );
  }

  if (search.status === "failed") {
    return (
      <section className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              href="/app"
              className="text-sm font-medium text-gray-500 hover:text-gray-900"
            >
              &larr; Back to searches
            </Link>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-gray-900">
              Search could not finish
            </h1>
          </div>
          <span className="rounded-full bg-red-50 border border-red-200 px-3 py-1 text-xs font-medium text-red-800">
            {STATUS_LABELS[search.status]}
          </span>
        </div>

        <div className="rounded-xl border border-red-200 bg-white p-6 space-y-4">
          <p className="text-sm text-gray-700">
            Something went wrong while checking public sources for this search.
            No credits were used.
          </p>
          <p className="text-sm text-gray-600">{search.product_text}</p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/app/new"
              className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800"
            >
              Start a new check
            </Link>
            <Link
              href="/app"
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-800 hover:bg-gray-50"
            >
              Back to searches
            </Link>
          </div>
        </div>
      </section>
    );
  }

  const [
    { data: resultsData },
    { data: creditRow },
    { data: statementsData },
  ] = await Promise.all([
    supabase
      .from("results")
      .select(
        "id, problem_statement_id, source, url, author_name, author_profile_url, posted_at, title, quote, pain_score, who, company_name, reason"
      )
      .eq("search_id", search.id)
      .eq("is_match", true),
    supabase
      .from("credits")
      .select("balance")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("problem_statements")
      .select("id, text")
      .eq("search_id", search.id)
      .eq("approved", true)
      .order("created_at", { ascending: true }),
  ]);

  const problemStatements = (statementsData ?? []) as Array<
    Pick<ProblemStatementRow, "id" | "text">
  >;

  const allMatches = (resultsData ?? []) as SearchResultItem[];
  const sortedMatches = sortMatchingResults(allMatches);
  const { visibleResults, totalCount, lockedCount } = sliceVisibleResults(
    sortedMatches,
    search.unlocked
  );

  const visibleIds = visibleResults.map((item) => item.id);
  const initialDrafts: Record<string, string> = {};
  const initialTracker: Record<string, TrackerControlsEntry> = {};

  if (visibleIds.length > 0) {
    const [{ data: draftsData }, { data: trackerData }] = await Promise.all([
      search.unlocked
        ? supabase
            .from("drafts")
            .select("result_id, message")
            .in("result_id", visibleIds)
        : Promise.resolve({ data: null }),
      supabase
        .from("tracker")
        .select("result_id, status, not_fit_reason, note, updated_at")
        .in("result_id", visibleIds),
    ]);

    if (search.unlocked) {
      for (const draft of (draftsData ?? []) as Array<
        Pick<DraftRow, "result_id" | "message">
      >) {
        initialDrafts[draft.result_id] = draft.message;
      }
    }

    for (const entry of (trackerData ?? []) as TrackerRow[]) {
      initialTracker[entry.result_id] = {
        result_id: entry.result_id,
        status: entry.status,
        not_fit_reason: entry.not_fit_reason,
        note: entry.note,
        updated_at: entry.updated_at,
      };
    }
  }

  const creditBalance =
    creditRow && typeof creditRow.balance === "number" ? creditRow.balance : 0;
  const verdict: Verdict = search.verdict ?? "rethink";

  return (
    <section className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            href="/app"
            className="text-sm font-medium text-gray-500 hover:text-gray-900"
          >
            &larr; Back to searches
          </Link>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-gray-900">
            Search results
          </h1>
          <p className="mt-1 text-sm text-gray-600">{search.product_text}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {formattedDate ? (
            <span className="text-gray-500">{formattedDate}</span>
          ) : null}
          <span
            className={`rounded-full border px-2.5 py-0.5 font-medium ${
              search.unlocked
                ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                : "border-gray-200 bg-gray-100 text-gray-700"
            }`}
          >
            {search.unlocked ? "Unlocked" : "Free preview"}
          </span>
        </div>
      </div>

      <SearchResultsView
        searchId={search.id}
        verdict={verdict}
        strongCount={search.strong_count}
        unlocked={search.unlocked}
        results={visibleResults}
        totalCount={totalCount}
        lockedCount={lockedCount}
        creditBalance={creditBalance}
        initialDrafts={initialDrafts}
        initialTracker={initialTracker}
        problemStatements={problemStatements}
        initialWeeklyAlertEnabled={Boolean(search.weekly_alert_enabled)}
        lastAlertCheckedAt={search.last_alert_checked_at ?? null}
        lastAlertNewCount={search.last_alert_new_count ?? 0}
        initialVoiceSample={search.voice_sample ?? null}
        initialShareToken={search.share_token ?? null}
      />
    </section>
  );
}
