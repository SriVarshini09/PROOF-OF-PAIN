import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import {
  createServerSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/db/server";
import type { ProblemStatementRow, SearchRow } from "@/lib/db/types";
import { ProblemEditor } from "./problem-editor";

export const dynamic = "force-dynamic";

const uuidSchema = z.string().uuid();

export default async function ReviewProblemsPage({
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
    .select("id, user_id, product_text, product_url, status")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  const search = searchData as Pick<
    SearchRow,
    "id" | "user_id" | "product_text" | "product_url" | "status"
  > | null;

  if (!search) {
    notFound();
  }

  if (search.status !== "draft") {
    redirect(`/app/search/${search.id}`);
  }

  const { data: statementsData } = await supabase
    .from("problem_statements")
    .select("id, text, search_phrases")
    .eq("search_id", search.id)
    .order("created_at", { ascending: true });

  const initialStatements = (statementsData ?? []) as Array<
    Pick<ProblemStatementRow, "id" | "text" | "search_phrases">
  >;

  return (
    <section className="mx-auto max-w-3xl space-y-6">
      <div>
        <Link
          href="/app/new"
          className="text-sm font-medium text-gray-500 hover:text-gray-900"
        >
          &larr; Start over
        </Link>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight text-gray-900">
          Review problem statements
        </h1>
        <p className="mt-1.5 text-sm text-gray-600">
          Edit, remove, or add statements in your customers&apos; own words. We
          use these search phrases to find public posts.
        </p>
      </div>

      <ProblemEditor
        searchId={search.id}
        productText={search.product_text}
        productUrl={search.product_url}
        initialStatements={initialStatements}
      />
    </section>
  );
}
