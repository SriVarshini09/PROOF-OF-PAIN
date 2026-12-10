import { NextResponse } from "next/server";
import { z } from "zod";
import { generateCallPrep } from "@/lib/ai/call-prep";
import { createServerSupabaseClient, isSupabaseConfigured } from "@/lib/db/server";
import type { ResultRow, SearchRow } from "@/lib/db/types";

const uuidSchema = z.string().uuid();

export async function POST(
  _request: Request,
  context: { params: Promise<{ resultId: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
  }

  const { resultId } = await context.params;
  if (!uuidSchema.safeParse(resultId).success) {
    return NextResponse.json({ error: "Result not found." }, { status: 404 });
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { data: resultData, error: resultError } = await supabase
    .from("results")
    .select("id, search_id, source, author_name, quote, reason")
    .eq("id", resultId)
    .maybeSingle();

  if (resultError) {
    console.error("[api/results/[resultId]/call-prep] Failed to load result:", resultError);
    return NextResponse.json({ error: "Could not load result." }, { status: 500 });
  }

  const result = resultData as Pick<
    ResultRow,
    "id" | "search_id" | "source" | "author_name" | "quote" | "reason"
  > | null;

  if (!result || !result.quote) {
    return NextResponse.json({ error: "Result not found." }, { status: 404 });
  }

  const { data: searchData, error: searchError } = await supabase
    .from("searches")
    .select("id, product_text, unlocked")
    .eq("id", result.search_id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (searchError) {
    console.error("[api/results/[resultId]/call-prep] Failed to load search:", searchError);
    return NextResponse.json({ error: "Could not load search." }, { status: 500 });
  }

  const search = searchData as Pick<SearchRow, "id" | "product_text" | "unlocked"> | null;
  if (!search) {
    return NextResponse.json({ error: "Result not found." }, { status: 404 });
  }

  if (!search.unlocked) {
    return NextResponse.json(
      { error: "Unlock this search before generating call prep." },
      { status: 403 }
    );
  }

  try {
    const callPrep = await generateCallPrep({
      productText: search.product_text,
      authorName: result.author_name,
      source: result.source,
      quote: result.quote,
      reason: result.reason,
    });

    if (!callPrep) {
      return NextResponse.json(
        { error: "Could not generate call prep right now. Try again." },
        { status: 502 }
      );
    }

    return NextResponse.json({ callPrep });
  } catch (err) {
    console.error("[api/results/[resultId]/call-prep] Failed:", err);
    return NextResponse.json(
      { error: "Could not generate call prep right now. Try again." },
      { status: 500 }
    );
  }
}
