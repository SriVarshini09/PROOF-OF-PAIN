import crypto from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { billingEvents, workspaces, type Database, type Workspace } from "@/db";
import { getEnv } from "@/lib/env";
import { getPlanDefinition, type PlanTier } from "./plans";

export type BillingProvider = "polar" | "paddle";
type PaidTier = Exclude<PlanTier, "free">;

export interface CheckoutSessionInput {
  planTier: PaidTier;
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
  return !env.POLAR_ACCESS_TOKEN && env.PADDLE_API_KEY ? "paddle" : "polar";
}

function catalogId(provider: BillingProvider, tier: PaidTier) {
  const prefix = provider === "polar" ? "POLAR_PRODUCT" : "PADDLE_PRICE";
  const key = `${prefix}_${tier.toUpperCase()}`;
  const id = process.env[key]?.trim();
  if (!id) throw new Error(`Missing ${key}`);
  return id;
}

export async function createCheckoutSession(
  input: CheckoutSessionInput
): Promise<CheckoutSessionResult> {
  const env = getEnv();
  const provider = detectBillingProvider();
  const polar = provider === "polar";
  const token = polar ? env.POLAR_ACCESS_TOKEN : env.PADDLE_API_KEY;
  const secret = polar ? env.POLAR_WEBHOOK_SECRET : env.PADDLE_WEBHOOK_SECRET;
  if (!token && process.env.NODE_ENV !== "production") {
    return {
      provider,
      mode: "stub",
      sessionId: `stub_${crypto.randomUUID()}`,
      checkoutUrl: "/pricing?checkout=stub",
      message: "Checkout preview only. Billing is not configured.",
    };
  }
  if (!token || !secret) throw new Error("Billing not configured");
  const id = catalogId(provider, input.planTier);
  const metadata = { workspace_id: input.workspaceId, plan_tier: input.planTier };
  const response = await fetch(
    polar ? "https://api.polar.sh/v1/checkouts/" : "https://api.paddle.com/transactions",
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify(
        polar
          ? {
              products: [id],
              success_url: input.successUrl,
              return_url: input.cancelUrl,
              customer_email: input.userEmail ?? undefined,
              metadata,
            }
          : { items: [{ price_id: id, quantity: 1 }], custom_data: metadata }
      ),
    }
  );
  if (!response.ok) throw new Error(`Checkout failed (${response.status})`);
  const body = await response.json();
  const session = polar ? body : body.data;
  const url = polar ? session?.url : session?.checkout?.url;
  if (
    !session?.id ||
    typeof session.id !== "string" ||
    typeof url !== "string" ||
    new URL(url).protocol !== "https:"
  ) {
    throw new Error("Invalid checkout response");
  }
  return { provider, mode: "live", sessionId: session.id, checkoutUrl: url };
}

export function verifyBillingWebhookSignature(params: {
  rawBody: string;
  signatureHeader: string | null;
  provider: BillingProvider;
  secret: string;
  webhookId?: string | null;
  webhookTimestamp?: string | null;
}): boolean {
  const { rawBody, signatureHeader, provider, secret, webhookId, webhookTimestamp } = params;
  if (!secret || !signatureHeader) return false;
  const polar = provider === "polar";
  const parts = signatureHeader.split(polar ? /\s+/ : /\s*;\s*/);
  const ts = polar ? webhookTimestamp : parts.find((s) => s.startsWith("ts="))?.slice(3);
  if (!ts || !/^\d+$/.test(ts) || Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false;
  if (polar && !webhookId) return false;
  const keys = [Buffer.from(secret)];
  if (polar && /^whsec_[a-zA-Z0-9+/]+={0,2}$/.test(secret)) {
    const decoded = Buffer.from(secret.slice(6), "base64");
    if (decoded.length) keys.push(decoded);
  }
  return keys.some((key) => {
    const hmac = crypto.createHmac("sha256", key);
    const expected = Buffer.from(
      polar
        ? `v1,${hmac.update(`${webhookId}.${ts}.${rawBody}`).digest("base64")}`
        : `h1=${hmac.update(`${ts}:${rawBody}`).digest("hex")}`
    );
    return parts.some((part) => {
      const candidate = Buffer.from(part);
      return candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected);
    });
  });
}

export type NormalizedBillingWebhookEvent = Pick<
  typeof billingEvents.$inferSelect,
  | "eventId"
  | "eventType"
  | "workspaceId"
  | "paymentId"
  | "subscriptionId"
  | "occurredAt"
  | "creditsToGrant"
  | "planTier"
  | "provider"
>;

const lifecycle = {
  polar: ["subscription.revoked", "subscription.past_due", "subscription.active"],
  paddle: [
    "subscription.canceled",
    "subscription.paused",
    "subscription.past_due",
    "subscription.resumed",
    "subscription.activated",
  ],
};

const eventData = z.object({
  id: z.string().min(1),
  status: z.string().optional(),
  paid: z.boolean().optional(),
  subscription_id: z.string().min(1).nullish(),
  subscription: z.object({ metadata: z.unknown().optional() }).nullish(),
  product_id: z.string().optional(),
  items: z.array(z.unknown()).optional(),
  metadata: z.unknown().optional(),
  custom_data: z.unknown().optional(),
});

const metadataSchema = z.object({
  workspace_id: z.uuid(),
  plan_tier: z.enum(["starter", "pro", "agency"]),
});

export function parseBillingWebhookEvent(
  payload: Record<string, unknown>,
  provider: BillingProvider,
  webhookId?: string | null
): NormalizedBillingWebhookEvent | null {
  const polar = provider === "polar";
  const eventType = polar ? payload.type : payload.event_type;
  const eventId = polar ? webhookId : payload.event_id;
  const time = polar ? payload.timestamp : payload.occurred_at;
  if (
    typeof eventType !== "string" ||
    typeof eventId !== "string" ||
    !eventId ||
    typeof time !== "string" ||
    !Number.isFinite(Date.parse(time))
  )
    return null;
  const payment = eventType === (polar ? "order.paid" : "transaction.completed");
  if (!payment && !lifecycle[provider].includes(eventType)) return null;
  const parsed = eventData.safeParse(payload.data);
  if (!parsed.success) return null;
  const data = parsed.data;
  let metadata = metadataSchema.safeParse(polar ? data.metadata : data.custom_data);
  if (!metadata.success && polar && payment && data.subscription_id) {
    metadata = metadataSchema.safeParse(data.subscription?.metadata);
  }
  if (!metadata.success) return null;
  const { workspace_id: workspaceId, plan_tier: planTier } = metadata.data;
  const subscriptionId = payment ? (data.subscription_id ?? null) : data.id;
  if ((planTier === "starter") !== (subscriptionId === null)) return null;
  if (payment) {
    if (polar) {
      if (
        data.status !== "paid" ||
        data.paid !== true ||
        data.product_id !== catalogId(provider, planTier)
      )
        return null;
    } else {
      const item = z
        .object({ price: z.object({ id: z.string() }), quantity: z.literal(1) })
        .safeParse(data.items?.[0]);
      if (
        data.status !== "completed" ||
        data.items?.length !== 1 ||
        !item.success ||
        item.data.price.id !== catalogId(provider, planTier)
      )
        return null;
    }
  }
  return {
    eventId,
    eventType,
    provider,
    workspaceId,
    planTier,
    subscriptionId,
    paymentId: payment ? data.id : null,
    occurredAt: new Date(time),
    creditsToGrant: payment ? getPlanDefinition(planTier).creditsGranted : 0,
  };
}

export function resolveBillingTier(events: NormalizedBillingWebhookEvent[]): PlanTier {
  const subscriptions = new Map<string, { active?: boolean; tier?: PlanTier }>();
  let tier: PlanTier = "free";
  for (const event of [...events].sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime())) {
    if (!event.subscriptionId) {
      if (event.paymentId) tier = "starter";
      continue;
    }
    const key = `${event.provider}:${event.subscriptionId}`;
    const state = subscriptions.get(key) ?? {};
    if (event.paymentId) state.tier ??= event.planTier;
    if (["subscription.revoked", "subscription.canceled"].includes(event.eventType)) {
      state.active = false;
    } else {
      state.active ??=
        Boolean(event.paymentId) ||
        ["subscription.active", "subscription.activated", "subscription.resumed"].includes(
          event.eventType
        );
    }
    subscriptions.set(key, state);
  }
  for (const state of subscriptions.values()) {
    if (!state.active) continue;
    if (state.tier === "agency") return "agency";
    if (state.tier === "pro") tier = "pro";
  }
  return tier;
}

export interface ProcessWebhookResult {
  applied: boolean;
  duplicate: boolean;
  workspace: Workspace | null;
}

export async function processBillingWebhookEvent(
  db: Database,
  event: NormalizedBillingWebhookEvent
): Promise<ProcessWebhookResult> {
  return db.transaction(async (tx) => {
    const byWorkspace = eq(workspaces.id, event.workspaceId);
    const [owner] = await tx
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(byWorkspace)
      .for("update");
    if (!owner) throw new Error("Billing workspace not found");
    const [receipt] = await tx
      .insert(billingEvents)
      .values(event)
      .onConflictDoNothing()
      .returning({ id: billingEvents.id });
    if (!receipt) return { applied: false, duplicate: true, workspace: null };
    const history = await tx
      .select()
      .from(billingEvents)
      .where(eq(billingEvents.workspaceId, event.workspaceId));
    const [workspace] = await tx
      .update(workspaces)
      .set({
        planTier: resolveBillingTier(history),
        creditsRemaining: sql`${workspaces.creditsRemaining} + ${event.creditsToGrant}`,
      })
      .where(byWorkspace)
      .returning();
    if (!workspace) throw new Error("Billing update failed");
    return { applied: true, duplicate: false, workspace };
  });
}
