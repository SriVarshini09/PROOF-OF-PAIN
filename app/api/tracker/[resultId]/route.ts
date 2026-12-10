import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createServerSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/db/server";
import type { TrackerRow } from "@/lib/db/types";

const uuidSchema = z.string().uuid();

const upsertTrackerSchema = z.object({
  status: z.enum([
    "new",
    "sent",
    "replied",
    "call_booked",
    "paid",
    "not_fit",
  ]),
  notFitReason: z
    .enum(["wrong_problem", "wrong_person", "too_old", "other"])
    .optional()
    .nullable(),
  note: z
    .string()
    .trim()
    .max(2000, "Keep your note under 2,000 characters.")
    .optional()
    .nullable(),
});

async function handleUpsertTracker(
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

  const parsed = upsertTrackerSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Invalid input.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  const { data: resultRow, error: ownershipError } = await supabase
    .from("results")
    .select("id, searches!inner(user_id)")
    .eq("id", resultId)
    .eq("searches.user_id", user.id)
    .maybeSingle();

  if (ownershipError) {
    console.error(
      "[api/tracker/[resultId]] Failed to verify result ownership:",
      ownershipError
    );
    return NextResponse.json(
      { error: "Could not verify result ownership." },
      { status: 500 }
    );
  }

  if (!resultRow) {
    return NextResponse.json({ error: "Result not found." }, { status: 404 });
  }

  const notFitReason =
    parsed.data.status === "not_fit"
      ? (parsed.data.notFitReason ?? null)
      : null;

  const note =
    parsed.data.note && parsed.data.note.length > 0 ? parsed.data.note : null;

  const updatedAt = new Date().toISOString();

  const { data: entry, error: upsertError } = await supabase
    .from("tracker")
    .upsert(
      {
        result_id: resultId,
        status: parsed.data.status,
        not_fit_reason: notFitReason,
        note,
        updated_at: updatedAt,
      },
      { onConflict: "result_id" }
    )
    .select("result_id, status, not_fit_reason, note, updated_at")
    .single();

  if (upsertError || !entry) {
    console.error(
      "[api/tracker/[resultId]] Failed to save tracker entry:",
      upsertError
    );
    return NextResponse.json(
      { error: "Could not save tracker status. Try again." },
      { status: 500 }
    );
  }

  return NextResponse.json({ entry: entry as TrackerRow }, { status: 200 });
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ resultId: string }> }
) {
  return handleUpsertTracker(request, context);
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ resultId: string }> }
) {
  return handleUpsertTracker(request, context);
}
