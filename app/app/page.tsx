import Link from "next/link";
import { redirect } from "next/navigation";
import {
  createServerSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/db/server";
import type { SearchRow, SearchStatus, Verdict } from "@/lib/db/types";
import {
  formatShortDate,
  STATUS_LABELS,
  truncateSnippet,
  VERDICT_BADGE_LABELS,
} from "@/lib/search-results";

export const dynamic = "force-dynamic";

const STATUS_BADGE_STYLES: Record<SearchStatus, string> = {
  draft: "border-gray-200 bg-gray-100 text-gray-700",
  running: "border-amber-200 bg-amber-50 text-amber-900",
  done: "border-gray-200 bg-white text-gray-700",
  failed: "border-red-200 bg-red-50 text-red-800",
};

const VERDICT_BADGE_STYLES: Record<Verdict, string> = {
  go: "border-emerald-200 bg-emerald-50 text-emerald-900",
  maybe: "border-amber-200 bg-amber-50 text-amber-900",
  rethink: "border-red-200 bg-red-50 text-red-900",
};

export default async function SearchesPage() {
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

  const { data } = await supabase
    .from("searches")
    .select(
      "id, product_text, status, verdict, strong_count, unlocked, created_at"
    )
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  const searches = (data ?? []) as Array<
    Pick<
      SearchRow,
      | "id"
      | "product_text"
      | "status"
      | "verdict"
      | "strong_count"
      | "unlocked"
      | "created_at"
    >
  >;

  return (
    <section className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-gray-900">
            Your searches
          </h1>
          <p className="mt-1 text-sm text-gray-600">
            Check whether real people publicly complain about the problem you
            solve.
          </p>
        </div>
        <Link
          href="/app/new"
          className="rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-gray-800"
        >
          Start free check
        </Link>
      </div>

      {searches.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 bg-white p-10 text-center space-y-4">
          <p className="text-sm text-gray-600">
            You have not run a check yet. Describe your product to see if people
            already talk about this problem in public.
          </p>
          <div>
            <Link
              href="/app/new"
              className="inline-block rounded-lg bg-gray-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-800"
            >
              Start free check
            </Link>
          </div>
        </div>
      ) : (
        <ul className="space-y-3">
          {searches.map((search) => {
            const href =
              search.status === "draft"
                ? `/app/search/${search.id}/problems`
                : `/app/search/${search.id}`;
            const dateLabel = formatShortDate(search.created_at);

            return (
              <li key={search.id}>
                <Link
                  href={href}
                  className="block rounded-xl border border-gray-200 bg-white p-5 transition-colors hover:border-gray-300 hover:bg-gray-50/50"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <p className="text-sm font-medium text-gray-900 sm:text-base max-w-2xl">
                      {truncateSnippet(search.product_text)}
                    </p>
                    {dateLabel ? (
                      <span className="shrink-0 text-xs text-gray-500">
                        {dateLabel}
                      </span>
                    ) : null}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-medium ${STATUS_BADGE_STYLES[search.status]}`}
                    >
                      {STATUS_LABELS[search.status]}
                    </span>

                    {search.verdict ? (
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-semibold ${VERDICT_BADGE_STYLES[search.verdict]}`}
                      >
                        {VERDICT_BADGE_LABELS[search.verdict]} ·{" "}
                        {search.strong_count} strong
                      </span>
                    ) : null}

                    {search.status === "done" ? (
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-medium ${
                          search.unlocked
                            ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                            : "border-gray-200 bg-gray-100 text-gray-700"
                        }`}
                      >
                        {search.unlocked ? "Unlocked" : "Locked preview"}
                      </span>
                    ) : null}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
