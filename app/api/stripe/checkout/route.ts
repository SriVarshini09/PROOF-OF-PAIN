import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createServerSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/db/server";
import { createCheckoutSession } from "@/lib/payments/stripe";

const checkoutBodySchema = z.object({
  pack: z.enum(["single", "three"]),
});

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Authentication service is not configured." },
      { status: 503 }
    );
  }

  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = checkoutBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Pack must be 'single' or 'three'." },
      { status: 400 }
    );
  }

  const origin =
    request.headers.get("origin") ?? new URL(request.url).origin;

  try {
    const session = await createCheckoutSession({
      userId: user.id,
      userEmail: user.email ?? null,
      pack: parsed.data.pack,
      origin,
    });

    return NextResponse.json({ url: session.url });
  } catch (err) {
    console.error("Failed to create Stripe Checkout session:", err);
    return NextResponse.json(
      { error: "Unable to start checkout right now. Please try again." },
      { status: 500 }
    );
  }
}
