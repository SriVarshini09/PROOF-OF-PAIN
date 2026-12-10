import { redirect } from "next/navigation";
import {
  createServerSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/db/server";
import type { NotFitReason, TrackerStatus } from "@/lib/db/types";
import type { Source } from "@/lib/fetchers/types";
import { TrackerList, type TrackerListItem } from "./tracker-list";

export const dynamic = "force-dynamic";

interface JoinedSearchRow {
  id: string;
  user_id: string;
  product_text: string;
}

interface JoinedResultRow {
  id: string;
  search_id: string;
  source: Source;
  url: string;
  author_name: string | null;
  author_profile_url: string | null;
  company_name: string | null;
  posted_at: string | null;
  title: string | null;
  quote: string | null;
  pain_score: number | null;
  searches: JoinedSearchRow | JoinedSearchRow[] | null;
}

interface JoinedTrackerRow {
  result_id: string;
  status: TrackerStatus;
  not_fit_reason: NotFitReason | null;
  note: string | null;
  updated_at: string;
  results: JoinedResultRow | JoinedResultRow[] | null;
}

function unwrapSingle<T>(value: T | T[] | null | undefined): T | null {
  if (!value) {
    return null;
  }
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

export default async function TrackerPage() {
  if (!isSupabaseConfigured()) {
    redirect("/login");
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data, error } = await supabase
    .from("tracker")
    .select(
      "result_id, status, not_fit_reason, note, updated_at, results!inner(id, search_id, source, url, author_name, author_profile_url, company_name, posted_at, title, quote, pain_score, searches!inner(id, user_id, product_text))"
    )
    .eq("results.searches.user_id", user.id)
    .order("updated_at", { ascending: false });

  if (error) {
    console.error("[app/tracker] Failed to load tracked conversations:", error);
  }

  const rows = (data ?? []) as unknown as JoinedTrackerRow[];
  const items: TrackerListItem[] = [];

  for (const row of rows) {
    const result = unwrapSingle(row.results);
    const search = unwrapSingle(result?.searches);
    if (!result || !search) {
      continue;
    }

    items.push({
      result_id: row.result_id,
      status: row.status,
      not_fit_reason: row.not_fit_reason,
      note: row.note,
      updated_at: row.updated_at,
      search_id: result.search_id,
      search_product_text: search.product_text,
      source: result.source,
      url: result.url,
      author_name: result.author_name,
      author_profile_url: result.author_profile_url,
      company_name: result.company_name,
      posted_at: result.posted_at,
      title: result.title,
      quote: result.quote,
      pain_score: result.pain_score,
    });
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-gray-900">
          Conversation tracker
        </h1>
        <p className="mt-1 text-sm text-gray-600">
          Track every person you reach out to across all of your searches.
        </p>
      </div>

      <TrackerList initialItems={items} />
    </section>
  );
}
