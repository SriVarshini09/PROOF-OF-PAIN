import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createServerSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/db/server";
import {
  InsufficientCreditsError,
  SearchNotFoundError,
  unlockSearch,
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

  try {
    const result = await unlockSearch(user.id, id);
    return NextResponse.json({
      unlocked: result.unlocked,
      balance: result.balance,
    });
  } catch (error) {
    if (error instanceof SearchNotFoundError) {
      return NextResponse.json({ error: "Search not found." }, { status: 404 });
    }
    if (error instanceof InsufficientCreditsError) {
      return NextResponse.json(
        { error: "Not enough credits", buyUrl: "/app/buy" },
        { status: 402 }
      );
    }
    console.error("[api/searches/unlock] Failed to unlock search:", error);
    return NextResponse.json(
      { error: "Could not unlock search. Try again." },
      { status: 500 }
    );
  }
}
