import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import {
  parseBillingWebhookEvent,
  processBillingWebhookEvent,
  verifyBillingWebhookSignature,
  type BillingProvider,
} from "@/lib/billing";
import { getEnv } from "@/lib/env";

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const env = getEnv();

  const paddleSig = request.headers.get("paddle-signature");
  const polarSig =
    request.headers.get("webhook-signature") ?? request.headers.get("x-polar-signature");

  const provider: BillingProvider = paddleSig ? "paddle" : "polar";
  const secret = provider === "paddle" ? env.PADDLE_WEBHOOK_SECRET : env.POLAR_WEBHOOK_SECRET;

  if (!secret) {
    return NextResponse.json(
      { error: `Webhook secret not configured for ${provider}` },
      { status: 503 }
    );
  }

  const verified = verifyBillingWebhookSignature({
    rawBody,
    signatureHeader: provider === "paddle" ? paddleSig : polarSig,
    provider,
    secret,
    webhookId: request.headers.get("webhook-id"),
    webhookTimestamp: request.headers.get("webhook-timestamp"),
  });

  if (!verified) {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON webhook payload" }, { status: 400 });
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return NextResponse.json({ error: "Invalid webhook payload" }, { status: 400 });
  }

  try {
    const event = parseBillingWebhookEvent(payload, provider, request.headers.get("webhook-id"));
    if (!event) {
      return NextResponse.json({ received: true, ignored: true });
    }
    const result = await processBillingWebhookEvent(getDb(), event);
    return NextResponse.json(
      {
        received: true,
        applied: result.applied,
        duplicate: result.duplicate,
        workspaceId: event.workspaceId,
        planTier: result.workspace?.planTier,
        creditsGranted: result.applied ? event.creditsToGrant : 0,
      },
      { status: 200 }
    );
  } catch {
    return NextResponse.json({ error: "Billing unavailable; retry delivery" }, { status: 503 });
  }
}
