import Stripe from "stripe";
import {
  PACKS,
  isCreditPack,
  recordStripePurchase,
  type CreditPack,
  type RecordStripePurchaseParams,
} from "@/lib/payments/credits";

let cachedStripe: Stripe | null = null;
let cachedSecretKey: string | null = null;

export function getStripeClient(): Stripe {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw new Error("Missing STRIPE_SECRET_KEY");
  }

  if (!cachedStripe || cachedSecretKey !== secretKey) {
    cachedStripe = new Stripe(secretKey);
    cachedSecretKey = secretKey;
  }

  return cachedStripe;
}

export class InvalidWebhookPayloadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidWebhookPayloadError";
  }
}

export interface CreateCheckoutSessionParams {
  userId: string;
  userEmail?: string | null;
  pack: CreditPack;
  origin: string;
}

export interface CreateCheckoutSessionDeps {
  stripe?: Pick<Stripe, "checkout">;
  env?: Record<string, string | undefined>;
}

export async function createCheckoutSession(
  params: CreateCheckoutSessionParams,
  deps?: CreateCheckoutSessionDeps
): Promise<{ id: string; url: string }> {
  const packConfig = PACKS[params.pack];
  const env = deps?.env ?? process.env;
  const priceId = env[packConfig.priceEnvVar];

  if (!priceId) {
    throw new Error(`Missing ${packConfig.priceEnvVar}`);
  }

  const stripe = deps?.stripe ?? getStripeClient();
  const normalizedOrigin = params.origin.replace(/\/+$/, "");

  const session = await stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [
      {
        price: priceId,
        quantity: 1,
      },
    ],
    customer_email: params.userEmail ?? undefined,
    client_reference_id: params.userId,
    metadata: {
      user_id: params.userId,
      pack: params.pack,
      credits: String(packConfig.credits),
    },
    success_url: `${normalizedOrigin}/app/buy?success=1`,
    cancel_url: `${normalizedOrigin}/app/buy?canceled=1`,
  });

  if (!session.url) {
    throw new Error("Stripe Checkout session did not return a URL");
  }

  return { id: session.id, url: session.url };
}

export interface HandleStripeWebhookDeps {
  recordPurchase?: (
    params: RecordStripePurchaseParams
  ) => Promise<{ applied: boolean }>;
}

export async function handleStripeWebhookEvent(
  event: Stripe.Event,
  deps?: HandleStripeWebhookDeps
): Promise<{ handled: boolean; applied: boolean }> {
  if (event.type !== "checkout.session.completed") {
    return { handled: false, applied: false };
  }

  const session = event.data.object as Stripe.Checkout.Session;
  const sessionId = session.id;
  const userId = session.metadata?.user_id?.trim();
  const rawPack = session.metadata?.pack;

  if (!sessionId) {
    throw new InvalidWebhookPayloadError(
      "Missing checkout session id in Stripe webhook event"
    );
  }

  if (!userId) {
    throw new InvalidWebhookPayloadError(
      "Missing user_id in Stripe checkout session metadata"
    );
  }

  if (!isCreditPack(rawPack)) {
    throw new InvalidWebhookPayloadError(
      `Invalid pack "${String(rawPack ?? "")}" in Stripe checkout session metadata`
    );
  }

  const packConfig = PACKS[rawPack];
  const recordPurchase = deps?.recordPurchase ?? recordStripePurchase;
  const { applied } = await recordPurchase({
    userId,
    stripeSessionId: sessionId,
    pack: rawPack,
    creditsAdded: packConfig.credits,
  });

  return { handled: true, applied };
}
