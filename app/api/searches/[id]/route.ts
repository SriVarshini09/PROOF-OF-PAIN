import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createServerSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/db/server";
import type { SearchRow } from "@/lib/db/types";

const uuidSchema = z.string().uuid();

export async function GET(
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

  const { data, error } = await supabase
    .from("searches")
    .select("id, status, verdict, strong_count, unlocked")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (error) {
    console.error("[api/searches/[id]] Failed to load search:", error);
    return NextResponse.json(
      { error: "Could not load search status." },
      { status: 500 }
    );
  }

  const search = data as Pick<
    SearchRow,
    "id" | "status" | "verdict" | "strong_count" | "unlocked"
  > | null;

  if (!search) {
    return NextResponse.json({ error: "Search not found." }, { status: 404 });
  }

  return NextResponse.json({
    id: search.id,
    status: search.status,
    verdict: search.verdict,
    strong_count: search.strong_count,
    unlocked: search.unlocked,
  });
}
