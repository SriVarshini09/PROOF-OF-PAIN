import { describe, expect, it, vi } from "vitest";
import type Stripe from "stripe";
import type { SupabaseClient } from "@supabase/supabase-js";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import {
  InsufficientCreditsError,
  PACKS,
  SearchNotFoundError,
  getCreditBalance,
  recordStripePurchase,
  unlockSearch,
  useCredit,
} from "@/lib/payments/credits";
import {
  InvalidWebhookPayloadError,
  createCheckoutSession,
  handleStripeWebhookEvent,
} from "@/lib/payments/stripe";

function makeCheckoutCompletedEvent(
  overrides: Partial<Stripe.Checkout.Session> = {}
): Stripe.Event {
  const session = {
    id: "cs_test_123",
    object: "checkout.session",
    mode: "payment",
    client_reference_id: "user-1",
    metadata: {
      user_id: "user-1",
      pack: "single",
      credits: "1",
    },
    ...overrides,
  } as unknown as Stripe.Checkout.Session;

  return {
    id: "evt_test_123",
    object: "event",
    api_version: "2026-01-28.clover",
    created: 1700000000,
    livemode: false,
    pending_webhooks: 1,
    request: null,
    type: "checkout.session.completed",
    data: {
      object: session,
    },
  } as unknown as Stripe.Event;
}

describe("PACKS config", () => {
  it("defines single and three credit packs", () => {
    expect(PACKS.single).toMatchObject({
      name: "Proof Pack",
      price: "$29",
      credits: 1,
      priceEnvVar: "STRIPE_PRICE_SINGLE",
    });
    expect(PACKS.three).toMatchObject({
      name: "3 Packs",
      price: "$69",
      credits: 3,
      priceEnvVar: "STRIPE_PRICE_THREE",
    });
  });
});

describe("getCreditBalance", () => {
  it("returns the user's current balance when a row exists", async () => {
    const maybeSingle = vi
      .fn()
      .mockResolvedValue({ data: { balance: 4 }, error: null });
    const eq = vi.fn().mockReturnValue({ maybeSingle });
    const select = vi.fn().mockReturnValue({ eq });
    const from = vi.fn().mockReturnValue({ select });
    const supabase = { from } as unknown as SupabaseClient;

    const balance = await getCreditBalance("user-1", supabase);

    expect(balance).toBe(4);
    expect(from).toHaveBeenCalledWith("credits");
    expect(eq).toHaveBeenCalledWith("user_id", "user-1");
  });

  it("returns 0 when the user has no credits row yet", async () => {
    const maybeSingle = vi.fn().mockResolvedValue({ data: null, error: null });
    const eq = vi.fn().mockReturnValue({ maybeSingle });
    const select = vi.fn().mockReturnValue({ eq });
    const from = vi.fn().mockReturnValue({ select });
    const supabase = { from } as unknown as SupabaseClient;

    const balance = await getCreditBalance("user-new", supabase);
    expect(balance).toBe(0);
  });
});

describe("useCredit", () => {
  it("decrements credits atomically via RPC when balance >= 1", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: 2, error: null });
    const supabaseAdmin = { rpc } as unknown as SupabaseClient;

    const result = await useCredit("user-1", supabaseAdmin);

    expect(result).toEqual({ balance: 2 });
    expect(rpc).toHaveBeenCalledWith("use_credit", { p_user_id: "user-1" });
  });

  it("throws InsufficientCreditsError when balance is 0", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "INSUFFICIENT_CREDITS" },
    });
    const supabaseAdmin = { rpc } as unknown as SupabaseClient;

    await expect(useCredit("user-empty", supabaseAdmin)).rejects.toBeInstanceOf(
      InsufficientCreditsError
    );
  });

  it("throws an error on unexpected database failures", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "connection timeout" },
    });
    const supabaseAdmin = { rpc } as unknown as SupabaseClient;

    await expect(useCredit("user-1", supabaseAdmin)).rejects.toThrow(
      "Failed to use credit: connection timeout"
    );
  });
});

describe("createCheckoutSession", () => {
  it("creates a one-time payment checkout session with expected metadata and URLs", async () => {
    const create = vi.fn().mockResolvedValue({
      id: "cs_test_abc",
      url: "https://checkout.stripe.com/c/pay/cs_test_abc",
    });
    const mockStripe = {
      checkout: { sessions: { create } },
    } as unknown as Pick<Stripe, "checkout">;

    const result = await createCheckoutSession(
      {
        userId: "user-42",
        userEmail: "founder@example.com",
        pack: "three",
        origin: "https://proofofpain.app/",
      },
      {
        stripe: mockStripe,
        env: {
          STRIPE_PRICE_SINGLE: "price_single_123",
          STRIPE_PRICE_THREE: "price_three_456",
        },
      }
    );

    expect(result).toEqual({
      id: "cs_test_abc",
      url: "https://checkout.stripe.com/c/pay/cs_test_abc",
    });
    expect(create).toHaveBeenCalledWith({
      mode: "payment",
      line_items: [{ price: "price_three_456", quantity: 1 }],
      customer_email: "founder@example.com",
      client_reference_id: "user-42",
      metadata: {
        user_id: "user-42",
        pack: "three",
        credits: "3",
      },
      success_url: "https://proofofpain.app/app/buy?success=1",
      cancel_url: "https://proofofpain.app/app/buy?canceled=1",
    });
  });

  it("throws when the required Stripe price env var is missing", async () => {
    const create = vi.fn();
    const mockStripe = {
      checkout: { sessions: { create } },
    } as unknown as Pick<Stripe, "checkout">;

    await expect(
      createCheckoutSession(
        {
          userId: "user-42",
          pack: "single",
          origin: "https://proofofpain.app",
        },
        {
          stripe: mockStripe,
          env: {},
        }
      )
    ).rejects.toThrow("Missing STRIPE_PRICE_SINGLE");
    expect(create).not.toHaveBeenCalled();
  });
});

describe("handleStripeWebhookEvent", () => {
  it("adds credits on checkout.session.completed and is idempotent on repeated events", async () => {
    const seenSessions = new Set<string>();
    let balance = 0;

    const rpc = vi.fn(
      async (
        fnName: string,
        args: {
          p_user_id: string;
          p_stripe_session_id: string;
          p_pack: string;
          p_credits_added: number;
        }
      ) => {
        expect(fnName).toBe("record_stripe_purchase");
        if (seenSessions.has(args.p_stripe_session_id)) {
          return { data: false, error: null };
        }
        seenSessions.add(args.p_stripe_session_id);
        balance += args.p_credits_added;
        return { data: true, error: null };
      }
    );
    const supabaseAdmin = { rpc } as unknown as SupabaseClient;

    const event = makeCheckoutCompletedEvent({
      id: "cs_test_repeat_1",
      metadata: {
        user_id: "user-1",
        pack: "three",
        credits: "3",
      },
    });

    const first = await handleStripeWebhookEvent(event, {
      recordPurchase: (params) => recordStripePurchase(params, supabaseAdmin),
    });
    const second = await handleStripeWebhookEvent(event, {
      recordPurchase: (params) => recordStripePurchase(params, supabaseAdmin),
    });

    expect(first).toEqual({ handled: true, applied: true });
    expect(second).toEqual({ handled: true, applied: false });
    expect(balance).toBe(3);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenNthCalledWith(1, "record_stripe_purchase", {
      p_user_id: "user-1",
      p_stripe_session_id: "cs_test_repeat_1",
      p_pack: "three",
      p_credits_added: 3,
    });
  });

  it("rejects checkout.session.completed when user_id metadata is missing", async () => {
    const recordPurchase = vi.fn();
    const event = makeCheckoutCompletedEvent({
      metadata: { pack: "single" },
    });

    await expect(
      handleStripeWebhookEvent(event, { recordPurchase })
    ).rejects.toBeInstanceOf(InvalidWebhookPayloadError);
    expect(recordPurchase).not.toHaveBeenCalled();
  });

  it("rejects checkout.session.completed when pack metadata is invalid", async () => {
    const recordPurchase = vi.fn();
    const event = makeCheckoutCompletedEvent({
      metadata: { user_id: "user-1", pack: "unlimited" },
    });

    await expect(
      handleStripeWebhookEvent(event, { recordPurchase })
    ).rejects.toBeInstanceOf(InvalidWebhookPayloadError);
    expect(recordPurchase).not.toHaveBeenCalled();
  });

  it("ignores unrelated Stripe event types without recording a purchase", async () => {
    const recordPurchase = vi.fn();
    const event = {
      id: "evt_other_1",
      object: "event",
      type: "payment_intent.succeeded",
      data: { object: { id: "pi_123" } },
    } as unknown as Stripe.Event;

    const result = await handleStripeWebhookEvent(event, { recordPurchase });

    expect(result).toEqual({ handled: false, applied: false });
    expect(recordPurchase).not.toHaveBeenCalled();
  });
});


describe("unlockSearch", () => {
  it("atomically unlocks a search and returns the updated balance", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [{ unlocked: true, balance: 2, already_unlocked: false }],
      error: null,
    });
    const supabaseAdmin = { rpc } as unknown as SupabaseClient;

    const result = await unlockSearch("user-1", "search-1", supabaseAdmin);

    expect(result).toEqual({
      unlocked: true,
      balance: 2,
      alreadyUnlocked: false,
    });
    expect(rpc).toHaveBeenCalledWith("unlock_search", {
      p_user_id: "user-1",
      p_search_id: "search-1",
    });
  });

  it("is idempotent when the search is already unlocked", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [{ unlocked: true, balance: 2, already_unlocked: true }],
      error: null,
    });
    const supabaseAdmin = { rpc } as unknown as SupabaseClient;

    const result = await unlockSearch("user-1", "search-1", supabaseAdmin);

    expect(result).toEqual({
      unlocked: true,
      balance: 2,
      alreadyUnlocked: true,
    });
  });

  it("throws InsufficientCreditsError when balance is 0", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "INSUFFICIENT_CREDITS" },
    });
    const supabaseAdmin = { rpc } as unknown as SupabaseClient;

    await expect(
      unlockSearch("user-empty", "search-1", supabaseAdmin)
    ).rejects.toBeInstanceOf(InsufficientCreditsError);
  });

  it("throws SearchNotFoundError when search does not belong to user", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: null,
      error: { message: "SEARCH_NOT_FOUND" },
    });
    const supabaseAdmin = { rpc } as unknown as SupabaseClient;

    await expect(
      unlockSearch("user-1", "search-missing", supabaseAdmin)
    ).rejects.toBeInstanceOf(SearchNotFoundError);
  });
});

describe("supabase migrations", () => {
  it("have unique numeric prefixes with no collisions", () => {
    const migrationsDir = join(process.cwd(), "supabase", "migrations");
    const files = readdirSync(migrationsDir).filter((f) => f.endsWith(".sql"));
    const prefixes = files.map((f) => f.split("_")[0]);
    expect(files.length).toBeGreaterThanOrEqual(6);
    expect(new Set(prefixes).size).toBe(prefixes.length);
  });
});
