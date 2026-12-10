import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createServerSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/db/server";

const uuidSchema = z.string().uuid();

const updateDraftSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Message cannot be empty.")
    .max(2000, "Keep your message under 2,000 characters."),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ resultId: string }> }
) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured." },
      { status: 503 }
    );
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 400 }
    );
  }

  const parsed = updateDraftSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Invalid message.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  const { data: resultRow, error: resultError } = await supabase
    .from("results")
    .select("id, search_id")
    .eq("id", resultId)
    .maybeSingle();

  if (resultError) {
    console.error("[api/drafts/[resultId]] Failed to load result:", resultError);
    return NextResponse.json(
      { error: "Could not verify result." },
      { status: 500 }
    );
  }

  if (!resultRow) {
    return NextResponse.json({ error: "Result not found." }, { status: 404 });
  }

  const { data: searchRow, error: searchError } = await supabase
    .from("searches")
    .select("id, unlocked")
    .eq("id", resultRow.search_id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (searchError) {
    console.error("[api/drafts/[resultId]] Failed to verify ownership:", searchError);
    return NextResponse.json(
      { error: "Could not verify search ownership." },
      { status: 500 }
    );
  }

  if (!searchRow) {
    return NextResponse.json({ error: "Result not found." }, { status: 404 });
  }

  if (!searchRow.unlocked) {
    return NextResponse.json(
      { error: "Unlock this search before editing drafts." },
      { status: 403 }
    );
  }

  const { error: upsertError } = await supabase.from("drafts").upsert(
    {
      result_id: resultId,
      message: parsed.data.message,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "result_id" }
  );

  if (upsertError) {
    console.error("[api/drafts/[resultId]] Failed to save draft:", upsertError);
    return NextResponse.json(
      { error: "Could not save draft. Try again." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    resultId,
    message: parsed.data.message,
  });
}
