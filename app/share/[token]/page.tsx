import Link from "next/link";
import { notFound } from "next/navigation";
import { PublicFooter, PublicHeader } from "@/components/public-shell";
import { createAdminClient } from "@/lib/db/admin";
import type { SearchRow, Verdict } from "@/lib/db/types";
import type { Source } from "@/lib/fetchers/types";
import { buildAnonymizedVerdictReport } from "@/lib/share-verdict";

export const dynamic = "force-dynamic";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{12,64}$/;

const VERDICT_STYLES: Record<Verdict, string> = {
  go: "border-emerald-200 bg-emerald-50 text-emerald-950",
  maybe: "border-amber-200 bg-amber-50 text-amber-950",
  rethink: "border-red-200 bg-red-50 text-red-950",
};

export default async function SharedVerdictPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  if (!TOKEN_PATTERN.test(token)) {
    notFound();
  }

  if (
    !process.env.NEXT_PUBLIC_SUPABASE_URL ||
    !process.env.SUPABASE_SERVICE_ROLE_KEY
  ) {
    notFound();
  }

  const admin = createAdminClient();
  const { data: searchData } = await admin
    .from("searches")
    .select("id, verdict, strong_count, status, created_at")
    .eq("share_token", token)
    .eq("status", "done")
    .maybeSingle();

  const search = searchData as Pick<
    SearchRow,
    "id" | "verdict" | "strong_count" | "status" | "created_at"
  > | null;

  if (!search) {
    notFound();
  }

  // Strictly select only anonymized fields — never author_name, author_profile_url, or url.
  const { data: resultsData } = await admin
    .from("results")
    .select("source, pain_score, quote, posted_at")
    .eq("search_id", search.id)
    .eq("is_match", true);

  const report = buildAnonymizedVerdictReport(
    search,
    (resultsData ?? []) as Array<{
      source: Source;
      pain_score: number | null;
      quote: string | null;
      posted_at: string | null;
    }>
  );

  return (
    <div className="flex min-h-screen flex-col bg-gray-50 text-gray-900">
      <PublicHeader />

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6">
        <div className="space-y-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Anonymized Proof of Pain Report · {report.createdAt.slice(0, 10)}
            </p>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-gray-900">
              Verified Public Demand Verdict
            </h1>
            <p className="mt-1 text-sm text-gray-600">
              All author handles, profile links, and original URLs are stripped
              from shared reports.
            </p>
          </div>

          <div
            className={`rounded-xl border p-5 ${VERDICT_STYLES[report.verdict]}`}
          >
            <p className="text-lg font-semibold">{report.verdictLine}</p>
            <p className="mt-1 text-xs opacity-80">
              Fixed rule: 20+ strong = Go · 5–19 = Maybe · &lt;5 = Rethink
              (strong = exact match, pain 4–5, posted within 365 days).
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border border-gray-200 bg-white p-5">
              <h2 className="text-sm font-semibold text-gray-900">
                Matches by public source ({report.totalMatches} total)
              </h2>
              <div className="mt-3 space-y-2.5">
                {report.sourceBreakdown.map((item) => {
                  const pct =
                    report.totalMatches > 0
                      ? Math.round((item.count / report.totalMatches) * 100)
                      : 0;
                  return (
                    <div key={item.source} className="space-y-1">
                      <div className="flex justify-between text-xs text-gray-700">
                        <span>{item.label}</span>
                        <span className="font-medium">{item.count}</span>
                      </div>
                      <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gray-900"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-xl border border-gray-200 bg-white p-5">
              <h2 className="text-sm font-semibold text-gray-900">
                Pain score breakdown
              </h2>
              <div className="mt-3 space-y-2.5">
                {report.painDistribution.map((item) => {
                  const pct =
                    report.totalMatches > 0
                      ? Math.round((item.count / report.totalMatches) * 100)
                      : 0;
                  return (
                    <div key={item.score} className="space-y-1">
                      <div className="flex justify-between text-xs text-gray-700">
                        <span>Pain {item.score}/5</span>
                        <span className="font-medium">{item.count}</span>
                      </div>
                      <div className="h-2 rounded-full bg-gray-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            item.score >= 4 ? "bg-emerald-600" : "bg-gray-400"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {report.sampleQuotes.length > 0 ? (
            <div className="rounded-xl border border-gray-200 bg-white p-5 space-y-3">
              <h2 className="text-sm font-semibold text-gray-900">
                Top anonymized quotes
              </h2>
              <div className="space-y-3">
                {report.sampleQuotes.map((sample, idx) => (
                  <blockquote
                    key={idx}
                    className="rounded-lg border border-gray-100 bg-gray-50 p-3.5"
                  >
                    <p className="text-sm font-medium text-gray-900">
                      “{sample.quote}”
                    </p>
                    <p className="mt-1.5 text-xs text-gray-500">
                      {sample.sourceLabel} · Pain {sample.painScore}/5
                    </p>
                  </blockquote>
                ))}
              </div>
            </div>
          ) : null}

          <div className="rounded-xl border border-gray-200 bg-white p-6 text-center space-y-3">
            <p className="text-sm font-medium text-gray-900">
              Want an honest verdict for your own product idea?
            </p>
            <Link
              href="/login"
              className="inline-block rounded-lg bg-gray-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-gray-800"
            >
              Start free check
            </Link>
          </div>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
