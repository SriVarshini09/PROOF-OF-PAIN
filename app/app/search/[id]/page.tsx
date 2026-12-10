import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import {
  createServerSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/db/server";
import type { ProblemStatementRow, SearchRow } from "@/lib/db/types";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

const STATUS_LABELS: Record<SearchRow["status"], string> = {
  draft: "Draft",
  running: "Searching public posts",
  done: "Complete",
  failed: "Failed",
};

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
    .select("id, user_id, product_text, product_url, status, verdict, strong_count, created_at")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  const search = searchData as Pick<
    SearchRow,
    "id" | "user_id" | "product_text" | "product_url" | "status" | "verdict" | "strong_count" | "created_at"
  > | null;

  if (!search) {
    notFound();
  }

  const { data: statementsData } = await supabase
    .from("problem_statements")
    .select("id, text, search_phrases")
    .eq("search_id", search.id)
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
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-gray-900">
            Search status
          </h1>
        </div>
        <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-800">
          {STATUS_LABELS[search.status]}
        </span>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-5 space-y-3">
        <p className="text-sm text-gray-800">{search.product_text}</p>
        {search.status === "running" ? (
          <p className="text-sm text-gray-600">
            We are checking Hacker News, GitHub issues, Stack Exchange, and
            public web posts for these problems. Refresh in a moment to see
            results.
          </p>
        ) : null}
        {search.status === "draft" ? (
          <div>
            <Link
              href={`/app/search/${search.id}/problems`}
              className="inline-block rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800"
            >
              Finish reviewing problem statements
            </Link>
          </div>
        ) : null}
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
