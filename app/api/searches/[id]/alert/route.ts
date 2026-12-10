import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient, isSupabaseConfigured } from "@/lib/db/server";
import type { SearchRow } from "@/lib/db/types";

const uuidSchema = z.string().uuid();
const bodySchema = z.object({
  enabled: z.boolean(),
});

export async function PATCH(
  request: Request,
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

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "enabled must be a boolean." }, { status: 400 });
  }

  const { data: searchData, error: loadError } = await supabase
    .from("searches")
    .select("id, unlocked, status")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (loadError) {
    console.error("[api/searches/[id]/alert] Failed to load search:", loadError);
    return NextResponse.json({ error: "Could not load search." }, { status: 500 });
  }

  const search = searchData as Pick<SearchRow, "id" | "unlocked" | "status"> | null;
  if (!search) {
    return NextResponse.json({ error: "Search not found." }, { status: 404 });
  }

  if (!search.unlocked || search.status !== "done") {
    return NextResponse.json(
      { error: "Unlock a completed search before enabling weekly alerts." },
      { status: 403 }
    );
  }

  const { data: updated, error: updateError } = await supabase
    .from("searches")
    .update({ weekly_alert_enabled: parsed.data.enabled })
    .eq("id", id)
    .eq("user_id", user.id)
    .select("weekly_alert_enabled, last_alert_checked_at, last_alert_new_count")
    .single();

  if (updateError || !updated) {
    console.error("[api/searches/[id]/alert] Failed to update alert:", updateError);
    return NextResponse.json({ error: "Could not update weekly alert." }, { status: 500 });
  }

  const row = updated as Pick<
    SearchRow,
    "weekly_alert_enabled" | "last_alert_checked_at" | "last_alert_new_count"
  >;

  return NextResponse.json({
    weeklyAlertEnabled: Boolean(row.weekly_alert_enabled),
    lastAlertCheckedAt: row.last_alert_checked_at ?? null,
    lastAlertNewCount: row.last_alert_new_count ?? 0,
  });
}
