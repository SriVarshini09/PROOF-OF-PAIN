import { NextResponse } from "next/server";
import { z } from "zod";
import { generateVoiceOfCustomerCopy } from "@/lib/ai/copy-builder";
import { createServerSupabaseClient, isSupabaseConfigured } from "@/lib/db/server";
import type { ResultRow, SearchRow } from "@/lib/db/types";

const uuidSchema = z.string().uuid();

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ error: "Supabase is not configured." }, { status: 503 });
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
    .select("id, product_text, unlocked")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (searchError) {
    console.error("[api/searches/[id]/copy] Failed to load search:", searchError);
    return NextResponse.json({ error: "Could not load search." }, { status: 500 });
  }

  const search = searchData as Pick<SearchRow, "id" | "product_text" | "unlocked"> | null;
  if (!search) {
    return NextResponse.json({ error: "Search not found." }, { status: 404 });
  }

  if (!search.unlocked) {
    return NextResponse.json(
      { error: "Unlock this search before generating Voice-of-Customer copy." },
      { status: 403 }
    );
  }

  const { data: resultsData, error: resultsError } = await supabase
    .from("results")
    .select("source, quote, pain_score")
    .eq("search_id", id)
    .eq("is_match", true)
    .order("pain_score", { ascending: false })
    .limit(15);

  if (resultsError) {
    console.error("[api/searches/[id]/copy] Failed to load results:", resultsError);
    return NextResponse.json({ error: "Could not load results." }, { status: 500 });
  }

  const quotes = ((resultsData ?? []) as Array<Pick<ResultRow, "source" | "quote" | "pain_score">>)
    .filter((r) => typeof r.quote === "string" && r.quote.trim().length > 0)
    .map((r) => ({
      source: r.source,
      quote: r.quote as string,
      painScore: r.pain_score,
    }));

  if (quotes.length === 0) {
    return NextResponse.json(
      { error: "No matching quotes available to build copy from." },
      { status: 400 }
    );
  }

  try {
    const copy = await generateVoiceOfCustomerCopy({
      productText: search.product_text,
      quotes,
    });

    if (!copy) {
      return NextResponse.json(
        { error: "Could not generate copy right now. Try again." },
        { status: 502 }
      );
    }

    return NextResponse.json({ copy });
  } catch (err) {
    console.error("[api/searches/[id]/copy] Copy generation failed:", err);
    return NextResponse.json(
      { error: "Could not generate copy right now. Try again." },
      { status: 500 }
    );
  }
}
