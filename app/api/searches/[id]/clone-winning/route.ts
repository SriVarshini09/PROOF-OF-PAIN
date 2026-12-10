import { NextResponse } from "next/server";
import { z } from "zod";
import { computeWhatWorked } from "@/lib/analytics/what-worked";
import {
  createServerSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/db/server";
import type {
  ProblemStatementRow,
  ResultRow,
  SearchRow,
  TrackerRow,
} from "@/lib/db/types";

const uuidSchema = z.string().uuid();

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
  }

  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Search not found." }, { status: 404 });
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { data: searchData, error: searchError } = await supabase
    .from("searches")
    .select("id, product_text, product_url")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (searchError) {
    console.error(
      "[api/searches/[id]/clone-winning] Failed to load search:",
      searchError
    );
    return NextResponse.json(
      { error: "Could not load search." },
      { status: 500 }
    );
  }

  const search = searchData as Pick<
    SearchRow,
    "id" | "product_text" | "product_url"
  > | null;

  if (!search) {
    return NextResponse.json({ error: "Search not found." }, { status: 404 });
  }

  const [
    { data: statementsData, error: statementsError },
    { data: resultsData, error: resultsError },
  ] = await Promise.all([
    supabase
      .from("problem_statements")
      .select("id, text, search_phrases")
      .eq("search_id", search.id)
      .order("created_at", { ascending: true }),
    supabase
      .from("results")
      .select("id, source, problem_statement_id")
      .eq("search_id", search.id),
  ]);

  if (statementsError || resultsError) {
    console.error(
      "[api/searches/[id]/clone-winning] Failed to load statements or results:",
      statementsError ?? resultsError
    );
    return NextResponse.json(
      { error: "Could not load search details." },
      { status: 500 }
    );
  }

  const statements = (statementsData ?? []) as Array<
    Pick<ProblemStatementRow, "id" | "text" | "search_phrases">
  >;
  const results = (resultsData ?? []) as Array<
    Pick<ResultRow, "id" | "source" | "problem_statement_id">
  >;

  const resultIds = results.map((row) => row.id);
  let trackerEntries: Array<
    Pick<TrackerRow, "result_id" | "status" | "not_fit_reason">
  > = [];

  if (resultIds.length > 0) {
    const { data: trackerData, error: trackerError } = await supabase
      .from("tracker")
      .select("result_id, status, not_fit_reason")
      .in("result_id", resultIds);

    if (trackerError) {
      console.error(
        "[api/searches/[id]/clone-winning] Failed to load tracker entries:",
        trackerError
      );
      return NextResponse.json(
        { error: "Could not load tracker data." },
        { status: 500 }
      );
    }

    trackerEntries = (trackerData ?? []) as Array<
      Pick<TrackerRow, "result_id" | "status" | "not_fit_reason">
    >;
  }

  const analytics = computeWhatWorked({
    problemStatements: statements.map((statement) => ({
      id: statement.id,
      text: statement.text,
    })),
    results,
    trackerEntries,
  });

  if (analytics.winningStatementIds.length === 0) {
    return NextResponse.json(
      { error: "No problem statements have replies yet." },
      { status: 400 }
    );
  }

  const winningIdSet = new Set(analytics.winningStatementIds);
  const winningStatements = statements.filter((statement) =>
    winningIdSet.has(statement.id)
  );

  const { data: newSearch, error: insertSearchError } = await supabase
    .from("searches")
    .insert({
      user_id: user.id,
      product_text: search.product_text,
      product_url: search.product_url,
      status: "draft",
    })
    .select("id")
    .single();

  if (insertSearchError || !newSearch) {
    console.error(
      "[api/searches/[id]/clone-winning] Failed to create cloned search:",
      insertSearchError
    );
    return NextResponse.json(
      { error: "Could not create a new search." },
      { status: 500 }
    );
  }

  const { error: insertStatementsError } = await supabase
    .from("problem_statements")
    .insert(
      winningStatements.map((statement) => ({
        search_id: newSearch.id,
        text: statement.text,
        search_phrases: statement.search_phrases,
        approved: true,
      }))
    );

  if (insertStatementsError) {
    console.error(
      "[api/searches/[id]/clone-winning] Failed to copy winning statements:",
      insertStatementsError
    );
    return NextResponse.json(
      { error: "Could not copy winning problem statements." },
      { status: 500 }
    );
  }

  return NextResponse.json({ searchId: newSearch.id }, { status: 201 });
}
