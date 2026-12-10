import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createServerSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/db/server";
import type { SearchRow } from "@/lib/db/types";
import {
  InsufficientCreditsError,
  useCredit as spendCredit,
} from "@/lib/payments/credits";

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

  const { data, error: fetchError } = await supabase
    .from("searches")
    .select("id, unlocked")
    .eq("id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  if (fetchError) {
    console.error("[api/searches/unlock] Failed to load search:", fetchError);
    return NextResponse.json(
      { error: "Could not load search." },
      { status: 500 }
    );
  }

  const search = data as Pick<SearchRow, "id" | "unlocked"> | null;
  if (!search) {
    return NextResponse.json({ error: "Search not found." }, { status: 404 });
  }

  if (search.unlocked) {
    return NextResponse.json({ unlocked: true });
  }

  let balance: number;
  try {
    const result = await spendCredit(user.id);
    balance = result.balance;
  } catch (error) {
    if (error instanceof InsufficientCreditsError) {
      return NextResponse.json(
        { error: "Not enough credits", buyUrl: "/app/buy" },
        { status: 402 }
      );
    }
    console.error("[api/searches/unlock] Failed to use credit:", error);
    return NextResponse.json(
      { error: "Could not unlock search. Try again." },
      { status: 500 }
    );
  }

  const { error: updateError } = await supabase
    .from("searches")
    .update({ unlocked: true })
    .eq("id", id)
    .eq("user_id", user.id);

  if (updateError) {
    console.error("[api/searches/unlock] Failed to mark search unlocked:", updateError);
    return NextResponse.json(
      { error: "Credit was used, but we could not update the search. Refresh to check." },
      { status: 500 }
    );
  }

  return NextResponse.json({ unlocked: true, balance });
}
