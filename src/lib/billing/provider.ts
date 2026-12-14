import crypto from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { Redis } from "@upstash/redis";
import { workspaces, type Database, type Workspace } from "@/db";
import { getEnv } from "@/lib/env";
import { getPlanDefinition, type PlanTier } from "./plans";

export type BillingProvider = "polar" | "paddle";

export interface CheckoutSessionInput {
  planTier: Exclude<PlanTier, "free">;
  workspaceId: string;
  userEmail?: string | null;
  successUrl: string;
  cancelUrl: string;
}

export interface CheckoutSessionResult {
  provider: BillingProvider;
  mode: "live" | "stub";
  sessionId: string;
  checkoutUrl: string;
  message?: string;
}

export function detectBillingProvider(): BillingProvider {
  const env = getEnv();
  if (env.POLAR_ACCESS_TOKEN) return "polar";
  if (env.PADDLE_API_KEY) return "paddle";
  return "polar";
}

/**
 * Creates a Merchant-of-Record checkout session via Polar.sh or Paddle.
 * Falls back cleanly to a compile-safe stub when billing keys are not configured.
 */
export async function createCheckoutSession(
  input: CheckoutSessionInput
): Promise<CheckoutSessionResult> {
  const env = getEnv();
  const plan = getPlanDefinition(input.planTier);

  if (env.POLAR_ACCESS_TOKEN) {
    const response = await fetch("https://api.polar.sh/v1/checkouts/custom/", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.POLAR_ACCESS_TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        product_price_id:
          process.env[`POLAR_PRICE_${input.planTier.toUpperCase()}`] ?? input.planTier,
        success_url: input.successUrl,
        customer_email: input.userEmail ?? undefined,
        metadata: {
          workspace_id: input.workspaceId,
          plan_tier: input.planTier,
          credits_granted: plan.creditsGranted,
        },
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      throw new Error(
        `Polar checkout creation failed (HTTP ${response.status}): ${errText.slice(0, 200)}`
      );
    }

    const data = (await response.json()) as { id?: string; url?: string };
    return {
      provider: "polar",
      mode: "live",
      sessionId: data.id ?? crypto.randomUUID(),
      checkoutUrl: data.url ?? input.successUrl,
    };
  }

  if (env.PADDLE_API_KEY) {
    const response = await fetch("https://api.paddle.com/transactions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.PADDLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        items: [
          {
            price_id: process.env[`PADDLE_PRICE_${input.planTier.toUpperCase()}`] ?? input.planTier,
            quantity: 1,
          },
        ],
        custom_data: {
          workspace_id: input.workspaceId,
          plan_tier: input.planTier,
          credits_granted: plan.creditsGranted,
        },
      }),
    });

    if (!response.ok) {
      const errText = await response.text().catch(() => "");
      throw new Error(
        `Paddle checkout creation failed (HTTP ${response.status}): ${errText.slice(0, 200)}`
      );
    }

    const data = (await response.json()) as {
      data?: { id?: string; checkout?: { url?: string } };
    };
    return {
      provider: "paddle",
      mode: "live",
      sessionId: data.data?.id ?? crypto.randomUUID(),
      checkoutUrl: data.data?.checkout?.url ?? input.successUrl,
    };
  }

  const stubId = `stub_${input.planTier}_${crypto.randomBytes(6).toString("hex")}`;
  const stubUrl = `/pricing?checkout=stub&plan=${encodeURIComponent(input.planTier)}&session=${encodeURIComponent(stubId)}`;

  return {
    provider: "polar",
    mode: "stub",
    sessionId: stubId,
    checkoutUrl: stubUrl,
    message:
      "Billing provider keys (POLAR_ACCESS_TOKEN or PADDLE_API_KEY) are not configured in this environment. Returning compile-safe stub session.",
  };
}

function timingSafeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verifies Polar.sh or Paddle webhook HMAC-SHA256 signatures using constant-time comparison.
 * - Polar: supports "v1,<base64>" (Standard Webhooks) or raw hex HMAC-SHA256 over rawBody (or "id.ts.body" when webhook-id & webhook-timestamp are provided)
 * - Paddle: supports "ts=<unix>;h1=<hex>" over "<ts>:<rawBody>"
 */
export function verifyBillingWebhookSignature(params: {
  rawBody: string;
  signatureHeader: string | null;
  provider: BillingProvider;
  secret: string;
  webhookId?: string | null;
  webhookTimestamp?: string | null;
}): boolean {
  const { rawBody, signatureHeader, provider, secret, webhookId, webhookTimestamp } = params;
  if (!signatureHeader || !secret) {
    return false;
  }

  if (provider === "paddle") {
    const parts = Object.fromEntries(
      signatureHeader
        .split(";")
        .map((segment) => segment.trim().split("="))
        .filter((pair): pair is [string, string] => pair.length === 2)
    );
    const ts = parts.ts;
    const h1 = parts.h1;
    if (!ts || !h1) {
      return false;
    }

    const expectedHex = crypto
      .createHmac("sha256", secret)
      .update(`${ts}:${rawBody}`)
      .digest("hex");

    return timingSafeCompareStrings(expectedHex, h1);
  }

  // Polar / Standard Webhooks
  const signedPayload =
    webhookId && webhookTimestamp ? `${webhookId}.${webhookTimestamp}.${rawBody}` : rawBody;

  const expectedHex = crypto.createHmac("sha256", secret).update(signedPayload).digest("hex");
  const expectedBase64 = crypto.createHmac("sha256", secret).update(signedPayload).digest("base64");

  const candidates = signatureHeader
    .split(/\s+/)
    .map((entry) => entry.trim())
    .filter(Boolean);

  for (const candidate of candidates) {
    const stripped = candidate.startsWith("v1,")
      ? candidate.slice(3)
      : candidate.startsWith("sha256=")
        ? candidate.slice(7)
        : candidate;

    if (
      timingSafeCompareStrings(expectedHex, stripped) ||
      timingSafeCompareStrings(expectedBase64, stripped)
    ) {
      return true;
    }
  }

  return false;
}

export interface NormalizedBillingWebhookEvent {
  eventId: string;
  provider: BillingProvider;
  eventType: string;
  workspaceId: string;
  planTier: PlanTier;
  creditsToGrant: number;
}

const VALID_PAID_TIERS = new Set<PlanTier>(["starter", "pro", "agency"]);

function parsePlanTier(raw: unknown): PlanTier | null {
  if (typeof raw !== "string") return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "starter" || normalized === "validation_pack" || normalized === "validation") {
    return "starter";
  }
  if (normalized === "pro" || normalized === "growth" || normalized === "radar") {
    return "pro";
  }
  if (normalized === "agency" || normalized === "studio") {
    return "agency";
  }
  if (normalized === "free") {
    return "free";
  }
  return null;
}

export function parseBillingWebhookEvent(
  payload: Record<string, unknown>,
  provider: BillingProvider
): NormalizedBillingWebhookEvent | null {
  const eventType = String(payload.type ?? payload.event_type ?? "");
  const data = (payload.data as Record<string, unknown> | undefined) ?? payload;
  const metadata =
    (data.metadata as Record<string, unknown> | undefined) ??
    (data.custom_data as Record<string, unknown> | undefined) ??
    (payload.metadata as Record<string, unknown> | undefined) ??
    {};

  const eventId = String(
    payload.id ??
      payload.event_id ??
      data.id ??
      crypto.createHash("sha256").update(JSON.stringify(payload)).digest("hex")
  );

  const workspaceId = String(metadata.workspace_id ?? metadata.workspaceId ?? "").trim();
  const planTier = parsePlanTier(metadata.plan_tier ?? metadata.planTier);

  if (!workspaceId || !planTier || !VALID_PAID_TIERS.has(planTier)) {
    return null;
  }

  // Only grant credits on successful purchase / subscription activation / renewal events
  const grantableTypes = new Set([
    "order.paid",
    "order.created",
    "checkout.updated",
    "subscription.active",
    "subscription.created",
    "subscription.updated",
    "transaction.completed",
    "transaction.paid",
    "subscription.activated",
  ]);

  if (eventType && !grantableTypes.has(eventType)) {
    return null;
  }

  const planDef = getPlanDefinition(planTier);
  const explicitCredits = Number(metadata.credits_granted ?? metadata.creditsGranted);
  const creditsToGrant =
    Number.isFinite(explicitCredits) && explicitCredits > 0
      ? Math.floor(explicitCredits)
      : planDef.creditsGranted;

  return {
    eventId,
    provider,
    eventType: eventType || "order.paid",
    workspaceId,
    planTier,
    creditsToGrant,
  };
}

const processedWebhookEventIds = new Set<string>();

export function resetProcessedWebhookEventsForTests(): void {
  processedWebhookEventIds.clear();
}

export interface ProcessWebhookResult {
  applied: boolean;
  duplicate: boolean;
  workspace: Workspace | null;
}

/**
 * Idempotently updates workspace tier and credits from a verified billing webhook event.
 * Uses Upstash Redis NX key when available, with an in-memory fallback set for single-instance/tests.
 */
export async function processBillingWebhookEvent(
  db: Database,
  event: NormalizedBillingWebhookEvent,
  options: { redis?: Redis | null } = {}
): Promise<ProcessWebhookResult> {
  const dedupeKey = `pop:billing:event:${event.provider}:${event.eventId}`;

  if (options.redis) {
    const acquired = await options.redis.set(dedupeKey, "1", {
      nx: true,
      ex: 60 * 60 * 24 * 7,
    });
    if (!acquired) {
      return { applied: false, duplicate: true, workspace: null };
    }
  } else {
    if (processedWebhookEventIds.has(dedupeKey)) {
      return { applied: false, duplicate: true, workspace: null };
    }
    processedWebhookEventIds.add(dedupeKey);
  }

  const [updated] = await db
    .update(workspaces)
    .set({
      planTier: event.planTier,
      creditsRemaining: sql`${workspaces.creditsRemaining} + ${event.creditsToGrant}`,
    })
    .where(eq(workspaces.id, event.workspaceId))
    .returning();

  if (!updated) {
    return { applied: false, duplicate: false, workspace: null };
  }

  return {
    applied: true,
    duplicate: false,
    workspace: updated,
  };
}
