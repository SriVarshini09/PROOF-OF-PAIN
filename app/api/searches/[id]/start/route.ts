import { NextResponse } from "next/server";
import { z } from "zod";
import { inngest } from "@/inngest/client";
import {
  createServerSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/db/server";

const uuidSchema = z.string().uuid();

const startSearchSchema = z.object({
  statements: z
    .array(
      z.object({
        text: z
          .string()
          .trim()
          .min(1, "Each problem statement must have text.")
          .max(500, "Keep each problem statement under 500 characters."),
        searchPhrases: z
          .array(
            z
              .string()
              .trim()
              .min(1, "Search phrases cannot be empty.")
              .max(120, "Keep each search phrase under 120 characters.")
          )
          .min(1, "Add at least one search phrase per problem statement.")
          .max(6, "Use at most 6 search phrases per problem statement."),
      })
    )
    .min(1, "Keep at least 1 problem statement.")
    .max(5, "Use at most 5 problem statements."),
});

export async function POST(
  request: Request,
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

  const { data: search, error: fetchError } = await supabase
    .from("searches")
    .select("id, status")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (fetchError || !search) {
    return NextResponse.json({ error: "Search not found." }, { status: 404 });
  }

  if (search.status !== "draft") {
    return NextResponse.json(
      { error: "This search has already started." },
      { status: 409 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 400 }
    );
  }

  const parsed = startSearchSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Invalid statements.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  const { data: claimedSearch, error: claimError } = await supabase
    .from("searches")
    .update({ status: "running" })
    .eq("id", id)
    .eq("user_id", user.id)
    .eq("status", "draft")
    .select("id")
    .maybeSingle();

  if (claimError) {
    console.error("[api/searches/start] Failed to update search status:", claimError);
    return NextResponse.json(
      { error: "Could not start the search. Try again." },
      { status: 500 }
    );
  }

  if (!claimedSearch) {
    return NextResponse.json(
      { error: "This search has already started." },
      { status: 409 }
    );
  }

  const revertToDraft = async () => {
    await supabase
      .from("searches")
      .update({ status: "draft" })
      .eq("id", id)
      .eq("user_id", user.id);
  };

  const { error: deleteError } = await supabase
    .from("problem_statements")
    .delete()
    .eq("search_id", id);

  if (deleteError) {
    console.error("[api/searches/start] Failed to replace statements:", deleteError);
    await revertToDraft();
    return NextResponse.json(
      { error: "Could not save your problem statements. Try again." },
      { status: 500 }
    );
  }

  const { error: insertError } = await supabase
    .from("problem_statements")
    .insert(
      parsed.data.statements.map((statement) => ({
        search_id: id,
        text: statement.text,
        search_phrases: statement.searchPhrases,
        approved: true,
      }))
    );

  if (insertError) {
    console.error("[api/searches/start] Failed to save statements:", insertError);
    await revertToDraft();
    return NextResponse.json(
      { error: "Could not save your problem statements. Try again." },
      { status: 500 }
    );
  }

  try {
    await inngest.send({
      name: "search/run",
      data: { searchId: id },
    });
  } catch (error) {
    console.error("[api/searches/start] Failed to enqueue search/run:", error);
    await supabase
      .from("searches")
      .update({ status: "draft" })
      .eq("id", id)
      .eq("user_id", user.id);

    return NextResponse.json(
      { error: "Could not queue the background search. Try again." },
      { status: 502 }
    );
  }

  return NextResponse.json({ searchId: id, status: "running" });
}
