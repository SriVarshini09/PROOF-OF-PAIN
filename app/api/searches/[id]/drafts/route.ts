import { NextResponse } from "next/server";
import { z } from "zod";
import {
  generateMessageDrafts,
  normalizeVoiceSample,
  selectTopStrongForDrafts,
} from "@/lib/ai/drafts";
import {
  createServerSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/db/server";
import type { DraftRow, ResultRow, SearchRow } from "@/lib/db/types";

const uuidSchema = z.string().uuid();

type DraftableResultRow = Pick<
  ResultRow,
  | "id"
  | "source"
  | "author_name"
  | "company_name"
  | "posted_at"
  | "title"
  | "quote"
  | "is_match"
  | "pain_score"
  | "reason"
>;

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

  let voiceSampleOverride: string | null | undefined;
  try {
    const rawBody = (await request.json().catch(() => null)) as {
      voiceSample?: unknown;
    } | null;
    if (rawBody && "voiceSample" in rawBody) {
      voiceSampleOverride =
        typeof rawBody.voiceSample === "string"
          ? normalizeVoiceSample(rawBody.voiceSample)
          : null;
    }
  } catch {
    voiceSampleOverride = undefined;
  }

  const { data: searchData, error: searchError } = await supabase
    .from("searches")
    .select("id, product_text, unlocked, voice_sample")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (searchError) {
    console.error("[api/searches/[id]/drafts] Failed to load search:", searchError);
    return NextResponse.json(
      { error: "Could not load search." },
      { status: 500 }
    );
  }

  const search = searchData as Pick<
    SearchRow,
    "id" | "product_text" | "unlocked" | "voice_sample"
  > | null;

  if (!search) {
    return NextResponse.json({ error: "Search not found." }, { status: 404 });
  }

  if (!search.unlocked) {
    return NextResponse.json(
      { error: "Unlock this search before generating drafts." },
      { status: 403 }
    );
  }

  const effectiveVoiceSample =
    voiceSampleOverride !== undefined
      ? voiceSampleOverride
      : normalizeVoiceSample(search.voice_sample);

  if (voiceSampleOverride !== undefined) {
    await supabase
      .from("searches")
      .update({ voice_sample: effectiveVoiceSample })
      .eq("id", id)
      .eq("user_id", user.id);
  }

  const { data: resultsData, error: resultsError } = await supabase
    .from("results")
    .select(
      "id, source, author_name, company_name, posted_at, title, quote, is_match, pain_score, reason"
    )
    .eq("search_id", id);

  if (resultsError) {
    console.error("[api/searches/[id]/drafts] Failed to load results:", resultsError);
    return NextResponse.json(
      { error: "Could not load search results." },
      { status: 500 }
    );
  }

  const allResults = (resultsData ?? []) as DraftableResultRow[];
  const topStrong = selectTopStrongForDrafts(allResults);

  if (topStrong.length === 0) {
    return NextResponse.json({ drafts: [] });
  }

  const topIds = topStrong.map((row) => row.id);
  const { data: existingData, error: existingError } = await supabase
    .from("drafts")
    .select("result_id, message")
    .in("result_id", topIds);

  if (existingError) {
    console.error(
      "[api/searches/[id]/drafts] Failed to load existing drafts:",
      existingError
    );
    return NextResponse.json(
      { error: "Could not load existing drafts." },
      { status: 500 }
    );
  }

  const draftMap = new Map<string, string>();
  for (const row of (existingData ?? []) as Array<
    Pick<DraftRow, "result_id" | "message">
  >) {
    draftMap.set(row.result_id, row.message);
  }

  const targetResults =
    voiceSampleOverride !== undefined
      ? topStrong
      : topStrong.filter((row) => !draftMap.has(row.id));

  if (targetResults.length > 0) {
    const generated = await generateMessageDrafts({
      productText: search.product_text,
      voiceSample: effectiveVoiceSample,
      results: targetResults.map((row) => ({
        id: row.id,
        authorName: row.author_name,
        companyName: row.company_name,
        source: row.source,
        quote: row.quote ?? row.title ?? "",
        title: row.title,
        reason: row.reason,
      })),
    });

    if (generated.length > 0) {
      const nowIso = new Date().toISOString();
      const { error: upsertError } = await supabase.from("drafts").upsert(
        generated.map((draft) => ({
          result_id: draft.resultId,
          message: draft.message,
          updated_at: nowIso,
        })),
        { onConflict: "result_id" }
      );

      if (upsertError) {
        console.error(
          "[api/searches/[id]/drafts] Failed to save generated drafts:",
          upsertError
        );
        return NextResponse.json(
          { error: "Could not save generated drafts. Try again." },
          { status: 500 }
        );
      }

      for (const draft of generated) {
        draftMap.set(draft.resultId, draft.message);
      }
    }
  }

  const drafts = topStrong
    .filter((row) => draftMap.has(row.id))
    .map((row) => ({
      resultId: row.id,
      message: draftMap.get(row.id) as string,
    }));

  return NextResponse.json({ drafts });
}
