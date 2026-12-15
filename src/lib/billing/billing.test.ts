import crypto from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { workspaces, type Database, type HomepageAudit } from "@/db";
import {
  applyPlanGatingToScan,
  checkCanRunNewScan,
  getPlanDefinition,
  getPlanEntitlements,
  ORDERED_PLANS,
} from "./plans";
import {
  parseBillingWebhookEvent,
  processBillingWebhookEvent,
  createCheckoutSession,
  resolveBillingTier,
  verifyBillingWebhookSignature,
} from "./provider";
import { resetEnvCache } from "@/lib/env";

describe("Billing plans, entitlements & Free-tier gating", () => {
  it("defines all 4 blueprint plans with exact pricing and credit grants", () => {
    expect(ORDERED_PLANS.map((p) => p.tier)).toEqual(["free", "starter", "pro", "agency"]);
    expect(getPlanDefinition("free").creditsGranted).toBe(1);
    expect(getPlanDefinition("starter").priceCents).toBe(2900);
    expect(getPlanDefinition("starter").creditsGranted).toBe(5);
    expect(getPlanDefinition("pro").priceCents).toBe(4900);
    expect(getPlanDefinition("pro").creditsGranted).toBe(20);
    expect(getPlanDefinition("agency").priceCents).toBe(14900);
    expect(getPlanDefinition("agency").creditsGranted).toBe(100);
    expect(getPlanEntitlements("agency").whiteLabelDossier).toBe(true);
    expect(getPlanEntitlements("free").canShareDossier).toBe(false);
  });

  it("gates Free tier to top 5 proofs and 1-headline Copy Audit preview while unlocking all for paid tiers", () => {
    const evidence = Array.from({ length: 12 }, (_, i) => ({ id: `ev-${i + 1}` }));
    const audit: HomepageAudit = {
      id: "audit-1",
      scanId: "scan-1",
      mismatchesJson: [
        { homepageCopy: "A", buyerLanguage: "B", explanation: "C", evidenceItemIds: ["ev-1"] },
        { homepageCopy: "D", buyerLanguage: "E", explanation: "F", evidenceItemIds: ["ev-2"] },
      ],
      heroRewritesJson: [
        { headline: "H1", subheadline: "S1", rationale: "R1", evidenceItemIds: ["ev-1"] },
        { headline: "H2", subheadline: "S2", rationale: "R2", evidenceItemIds: ["ev-2"] },
      ],
      objectionsJson: [{ objection: "O1", suggestedResponse: "R1", evidenceItemIds: ["ev-1"] }],
    };

    const freeView = applyPlanGatingToScan({ planTier: "free", evidence, homepageAudit: audit });
    expect(freeView.visibleEvidence).toHaveLength(5);
    expect(freeView.hiddenEvidenceCount).toBe(7);
    expect(freeView.isEvidenceGated).toBe(true);
    expect(freeView.isCopyAuditPreview).toBe(true);
    expect(freeView.gatedHomepageAudit?.heroRewritesJson).toHaveLength(1);
    expect(freeView.gatedHomepageAudit?.mismatchesJson).toHaveLength(1);
    expect(freeView.gatedHomepageAudit?.objectionsJson).toHaveLength(0);

    const starterView = applyPlanGatingToScan({
      planTier: "starter",
      evidence,
      homepageAudit: audit,
    });
    expect(starterView.visibleEvidence).toHaveLength(12);
    expect(starterView.isEvidenceGated).toBe(false);
    expect(starterView.isCopyAuditPreview).toBe(false);
    expect(starterView.gatedHomepageAudit?.heroRewritesJson).toHaveLength(2);
    expect(starterView.gatedHomepageAudit?.objectionsJson).toHaveLength(1);
  });

  it("enforces anonymous 1-check limit and requires auth or upgrade when credits hit 0", () => {
    expect(
      checkCanRunNewScan({ planTier: "free", creditsRemaining: 1, isAuthenticated: false }).allowed
    ).toBe(true);

    const anonDepleted = checkCanRunNewScan({
      planTier: "free",
      creditsRemaining: 0,
      isAuthenticated: false,
    });
    expect(anonDepleted.allowed).toBe(false);
    expect(anonDepleted.requiresAuth).toBe(true);

    const authedDepleted = checkCanRunNewScan({
      planTier: "free",
      creditsRemaining: 0,
      isAuthenticated: true,
    });
    expect(authedDepleted.allowed).toBe(false);
    expect(authedDepleted.requiresUpgrade).toBe(true);
  });
});

describe("Billing HMAC webhook verification & idempotent credit grants", () => {
  const workspaceId = "11111111-1111-4111-8111-111111111111";
  const metadata = { workspace_id: workspaceId, plan_tier: "pro", credits_granted: 999 };
  const order = {
    timestamp: "2026-12-01T00:00:00Z",
    type: "order.paid",
    data: {
      id: "order-1",
      product_id: "growth",
      status: "paid",
      paid: true,
      subscription_id: "sub1",
      metadata,
    },
  };
  const checkout = {
    workspaceId,
    planTier: "pro" as const,
    successUrl: "https://example.org/app",
    cancelUrl: "https://example.org/pricing",
  };

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    resetEnvCache();
  });

  it("uses configured Polar products and requires a provider-issued checkout URL", async () => {
    vi.stubEnv("POLAR_ACCESS_TOKEN", "fixture");
    vi.stubEnv("POLAR_WEBHOOK_SECRET", "fixture");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ id: "session", url: "https://example.org/pay" }))
      .mockResolvedValueOnce(Response.json({ id: "session" }));
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("POLAR_PRODUCT_PRO", "");
    await expect(createCheckoutSession(checkout)).rejects.toThrow("POLAR_PRODUCT_PRO");
    expect(fetchMock).not.toHaveBeenCalled();
    vi.stubEnv("POLAR_PRODUCT_PRO", "growth");
    await expect(createCheckoutSession(checkout)).resolves.toMatchObject({
      mode: "live",
      checkoutUrl: "https://example.org/pay",
    });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toMatchObject({
      products: ["growth"],
      metadata: { workspace_id: workspaceId, plan_tier: "pro" },
    });
    await expect(createCheckoutSession(checkout)).rejects.toThrow("Invalid checkout");
  });

  it("binds Paddle checkout and transaction fulfillment to the configured price", async () => {
    vi.stubEnv("POLAR_ACCESS_TOKEN", "");
    vi.stubEnv("PADDLE_API_KEY", "fixture");
    vi.stubEnv("PADDLE_WEBHOOK_SECRET", "fixture");
    vi.stubEnv("PADDLE_PRICE_PRO", "pri_growth");
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        Response.json({ data: { id: "txn", checkout: { url: "https://example.org/pay" } } })
      );
    vi.stubGlobal("fetch", fetchMock);
    await expect(createCheckoutSession(checkout)).resolves.toMatchObject({
      provider: "paddle",
      sessionId: "txn",
    });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body)).toMatchObject({
      items: [{ price_id: "pri_growth", quantity: 1 }],
      custom_data: { workspace_id: workspaceId, plan_tier: "pro" },
    });
    const event = {
      event_id: "evt",
      event_type: "transaction.completed",
      occurred_at: order.timestamp,
      data: {
        id: "txn",
        status: "completed",
        subscription_id: "sub",
        custom_data: metadata,
        items: [{ quantity: 1, price: { id: "pri_growth" } }],
      },
    };
    expect(parseBillingWebhookEvent(event, "paddle")).toMatchObject({
      creditsToGrant: 20,
      paymentId: "txn",
    });
    expect(
      parseBillingWebhookEvent({ ...event, event_type: "transaction.paid" }, "paddle")
    ).toBeNull();
    vi.stubEnv("PADDLE_PRICE_PRO", "different");
    expect(parseBillingWebhookEvent(event, "paddle")).toBeNull();
  });

  it("rejects incomplete, stale and raw-body signatures and accepts rotated Standard Webhooks keys", () => {
    const key = Buffer.from("fixture-secret");
    const secret = `whsec_${key.toString("base64")}`;
    const sign = (ts: string) => ({
      rawBody: "{}",
      provider: "polar" as const,
      secret,
      webhookId: "msg",
      webhookTimestamp: ts,
      signatureHeader: `v1,old v1,${crypto.createHmac("sha256", key).update(`msg.${ts}.{}`).digest("base64")}`,
    });
    const current = sign(String(Math.floor(Date.now() / 1000)));
    expect(verifyBillingWebhookSignature(current)).toBe(true);
    expect(verifyBillingWebhookSignature(sign("12345"))).toBe(false);
    expect(verifyBillingWebhookSignature({ ...current, webhookId: null })).toBe(false);
    expect(
      verifyBillingWebhookSignature({
        ...current,
        signatureHeader: crypto.createHmac("sha256", secret).update("{}").digest("hex"),
      })
    ).toBe(false);
  });

  it("does not grant on pending orders, changed products, checkouts or lifecycle notifications", () => {
    vi.stubEnv("POLAR_PRODUCT_PRO", "growth");
    for (const type of [
      "",
      "order.created",
      "checkout.updated",
      "subscription.updated",
      "transaction.completed",
    ]) {
      expect(parseBillingWebhookEvent({ ...order, type }, "polar", "evt")).toBeNull();
    }
    for (const data of [
      { paid: false },
      { status: "pending" },
      { product_id: "wrong" },
      { subscription_id: null },
    ]) {
      expect(
        parseBillingWebhookEvent({ ...order, data: { ...order.data, ...data } }, "polar", "evt")
      ).toBeNull();
    }
    const subscription = (type: string, day: number) =>
      parseBillingWebhookEvent(
        { type, timestamp: `2026-12-0${day}T00:00:00Z`, data: { id: "sub1", metadata } },
        "polar",
        type
      )!;
    const active = subscription("subscription.active", 3);
    const due = subscription("subscription.past_due", 2);
    const revoked = subscription("subscription.revoked", 4);
    const payment = parseBillingWebhookEvent(order, "polar", "payment")!;
    const pack = { ...payment, subscriptionId: null, planTier: "starter" as const };
    expect(active.creditsToGrant).toBe(0);
    expect(resolveBillingTier([active])).toBe("free");
    expect(resolveBillingTier([due, payment])).toBe("free");
    expect(resolveBillingTier([active, pack, payment, due])).toBe("pro");
    expect(resolveBillingTier([revoked, payment, pack, active])).toBe("starter");
    expect(
      resolveBillingTier([
        revoked,
        payment,
        { ...payment, subscriptionId: "second", planTier: "agency" },
      ])
    ).toBe("agency");
  });

  it("verifies Polar Standard Webhooks HMAC-SHA256 signatures and rejects tampered payloads", () => {
    const secret = "whsec_polar_test_secret";
    const rawBody = JSON.stringify({
      id: "evt_polar_1",
      type: "order.paid",
      data: { metadata: { workspace_id: "ws-1", plan_tier: "starter" } },
    });
    const webhookId = "msg_123";
    const webhookTimestamp = String(Math.floor(Date.now() / 1000));
    const sigBase64 = crypto
      .createHmac("sha256", secret)
      .update(`${webhookId}.${webhookTimestamp}.${rawBody}`)
      .digest("base64");

    expect(
      verifyBillingWebhookSignature({
        rawBody,
        signatureHeader: `v1,${sigBase64}`,
        provider: "polar",
        secret,
        webhookId,
        webhookTimestamp,
      })
    ).toBe(true);

    expect(
      verifyBillingWebhookSignature({
        rawBody: rawBody + " ",
        signatureHeader: `v1,${sigBase64}`,
        provider: "polar",
        secret,
        webhookId,
        webhookTimestamp,
      })
    ).toBe(false);
  });

  it("verifies Paddle ts;h1 HMAC-SHA256 signatures", () => {
    const secret = "pdl_ntfset_test_secret";
    const ts = String(Math.floor(Date.now() / 1000));
    const rawBody = JSON.stringify({
      event_id: "evt_paddle_1",
      event_type: "transaction.completed",
      data: { custom_data: { workspace_id: "ws-2", plan_tier: "pro" } },
    });
    const h1 = crypto.createHmac("sha256", secret).update(`${ts}:${rawBody}`).digest("hex");

    expect(
      verifyBillingWebhookSignature({
        rawBody,
        signatureHeader: `ts=${ts};h1=${h1}`,
        provider: "paddle",
        secret,
      })
    ).toBe(true);
  });

  it("processes billing webhook events idempotently and grants credits only once", async () => {
    vi.stubEnv("POLAR_PRODUCT_PRO", "growth");
    const event = parseBillingWebhookEvent(order, "polar", "evt_idempotent_1");
    expect(event).not.toBeNull();
    expect(event?.creditsToGrant).toBe(20);

    const returningMock = vi.fn().mockResolvedValue([
      {
        id: event!.workspaceId,
        ownerUserId: "user-1",
        visitorTokenHash: "hash-1",
        planTier: "pro",
        creditsRemaining: 21,
        createdAt: new Date(),
      },
    ]);
    const receipt = vi
      .fn()
      .mockResolvedValueOnce([{ id: "1" }])
      .mockResolvedValue([]);
    const tx = {
      select: () => ({
        from: (table: unknown) => ({
          where: () => (table === workspaces ? { for: () => [{ id: workspaceId }] } : [event]),
        }),
      }),
      insert: () => ({ values: () => ({ onConflictDoNothing: () => ({ returning: receipt }) }) }),
      update: vi.fn(() => ({
        set: vi.fn(() => ({
          where: vi.fn(() => ({
            returning: returningMock,
          })),
        })),
      })),
    };
    const mockDb = {
      transaction: (run: (db: typeof tx) => unknown) => run(tx),
    } as unknown as Database;

    const first = await processBillingWebhookEvent(mockDb, event!);
    expect(first.applied).toBe(true);
    expect(first.duplicate).toBe(false);
    expect(first.workspace?.planTier).toBe("pro");

    const second = await processBillingWebhookEvent(mockDb, event!);
    expect(second.applied).toBe(false);
    expect(second.duplicate).toBe(true);
    expect(returningMock).toHaveBeenCalledTimes(1);
  });
});
