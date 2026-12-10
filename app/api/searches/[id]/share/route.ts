import { randomBytes } from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient, isSupabaseConfigured } from "@/lib/db/server";
import type { SearchRow } from "@/lib/db/types";

const uuidSchema = z.string().uuid();

function generateShareToken(): string {
  return randomBytes(18).toString("base64url");
}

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

  const { data: searchData, error: loadError } = await supabase
    .from("searches")
    .select("id, status, share_token")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (loadError) {
    console.error("[api/searches/[id]/share] Failed to load search:", loadError);
    return NextResponse.json({ error: "Could not load search." }, { status: 500 });
  }

  const search = searchData as Pick<SearchRow, "id" | "status" | "share_token"> | null;
  if (!search) {
    return NextResponse.json({ error: "Search not found." }, { status: 404 });
  }

  if (search.status !== "done") {
    return NextResponse.json(
      { error: "Only completed searches can be shared." },
      { status: 400 }
    );
  }

  if (search.share_token) {
    return NextResponse.json({
      shareToken: search.share_token,
      sharePath: `/share/${search.share_token}`,
    });
  }

  const token = generateShareToken();
  const { error: updateError } = await supabase
    .from("searches")
    .update({ share_token: token })
    .eq("id", id)
    .eq("user_id", user.id);

  if (updateError) {
    console.error("[api/searches/[id]/share] Failed to enable sharing:", updateError);
    return NextResponse.json({ error: "Could not create share link." }, { status: 500 });
  }

  return NextResponse.json({
    shareToken: token,
    sharePath: `/share/${token}`,
  });
}

export async function DELETE(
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

  const { error: updateError } = await supabase
    .from("searches")
    .update({ share_token: null })
    .eq("id", id)
    .eq("user_id", user.id);

  if (updateError) {
    console.error("[api/searches/[id]/share] Failed to revoke sharing:", updateError);
    return NextResponse.json({ error: "Could not revoke share link." }, { status: 500 });
  }

  return NextResponse.json({ shareToken: null });
}
