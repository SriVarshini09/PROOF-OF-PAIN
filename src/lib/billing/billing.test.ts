import crypto from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database, HomepageAudit } from "@/db";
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
  resetProcessedWebhookEventsForTests,
  verifyBillingWebhookSignature,
} from "./provider";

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
  beforeEach(() => {
    resetProcessedWebhookEventsForTests();
  });

  it("verifies Polar Standard Webhooks HMAC-SHA256 signatures and rejects tampered payloads", () => {
    const secret = "whsec_polar_test_secret";
    const rawBody = JSON.stringify({
      id: "evt_polar_1",
      type: "order.paid",
      data: { metadata: { workspace_id: "ws-1", plan_tier: "starter" } },
    });
    const webhookId = "msg_123";
    const webhookTimestamp = "1734000000";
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
    const ts = "1734000100";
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
    const event = parseBillingWebhookEvent(
      {
        id: "evt_idempotent_1",
        type: "order.paid",
        data: { metadata: { workspace_id: "ws-upgrade-1", plan_tier: "pro" } },
      },
      "polar"
    );
    expect(event).not.toBeNull();
    expect(event?.creditsToGrant).toBe(20);

    const returningMock = vi.fn().mockResolvedValue([
      {
        id: "ws-upgrade-1",
        ownerUserId: "user-1",
        visitorTokenHash: "hash-1",
        planTier: "pro",
        creditsRemaining: 21,
        createdAt: new Date(),
      },
    ]);
    const mockDb = {
      update: vi.fn(() => ({
        set: vi.fn(() => ({
          where: vi.fn(() => ({
            returning: returningMock,
          })),
        })),
      })),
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
