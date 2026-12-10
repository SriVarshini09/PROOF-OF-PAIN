import { NextResponse } from "next/server";
import {
  InvalidWebhookPayloadError,
  getStripeClient,
  handleStripeWebhookEvent,
} from "@/lib/payments/stripe";

export async function POST(request: Request) {
  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json(
      { error: "Missing stripe-signature header." },
      { status: 400 }
    );
  }

  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error("Missing STRIPE_WEBHOOK_SECRET");
    return NextResponse.json(
      { error: "Stripe webhook secret is not configured." },
      { status: 500 }
    );
  }

  const rawBody = await request.text();

  let event;
  try {
    const stripe = getStripeClient();
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err) {
    console.error("Stripe webhook signature verification failed:", err);
    return NextResponse.json(
      { error: "Invalid Stripe webhook signature." },
      { status: 400 }
    );
  }

  try {
    const result = await handleStripeWebhookEvent(event);
    return NextResponse.json(
      {
        received: true,
        handled: result.handled,
        applied: result.applied,
      },
      { status: 200 }
    );
  } catch (err) {
    if (err instanceof InvalidWebhookPayloadError) {
      console.error("Invalid Stripe webhook metadata:", err.message);
      return NextResponse.json({ error: err.message }, { status: 400 });
    }
    console.error("Stripe webhook processing failed:", err);
    return NextResponse.json(
      { error: "Failed to process Stripe webhook." },
      { status: 500 }
    );
  }
}
