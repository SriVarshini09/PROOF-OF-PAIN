import { createHmac } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as checkout } from "@/app/api/billing/checkout/route";
import { POST as webhook } from "@/app/api/webhooks/billing/route";
import { resetEnvCache } from "@/lib/env";

const fixtures = vi.hoisted(() => ({
  resolve: vi.fn(),
  transaction: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ resolveActiveWorkspace: fixtures.resolve }));
vi.mock("@/db", async (load) => ({
  ...(await load<typeof import("@/db")>()),
  getDb: () => ({ transaction: fixtures.transaction }),
}));

const workspaceId = "11111111-1111-4111-8111-111111111111";
const secret = "fixture-signing-key";
const user = { id: "user", email: "buyer@example.org" };
const workspace = { ownerUserId: user.id, id: workspaceId, planTier: "free" };

function checkoutRequest() {
  return new NextRequest("https://example.org/api/billing/checkout", {
    method: "POST",
    body: JSON.stringify({ planTier: "starter", workspaceId: "not-the-active-workspace" }),
  });
}

function delivery(type: string, valid = true) {
  const body = JSON.stringify({
    type,
    timestamp: "2026-12-01T00:00:00Z",
    data: {
      id: "order",
      paid: true,
      status: "paid",
      product_id: "pack",
      metadata: { workspace_id: workspaceId, plan_tier: "starter" },
    },
  });
  const ts = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", secret).update(`evt.${ts}.${body}`).digest("base64");
  return new NextRequest("https://example.org/api/webhooks/billing", {
    method: "POST",
    headers: {
      "webhook-id": "evt",
      "webhook-timestamp": ts,
      "webhook-signature": `v1,${signature}`,
    },
    body: valid ? body : `${body} `,
  });
}

describe("billing endpoints with fixture credentials", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fixtures.fetch);
    vi.stubEnv("POLAR_ACCESS_TOKEN", "fixture");
    vi.stubEnv("POLAR_WEBHOOK_SECRET", secret);
    vi.stubEnv("POLAR_PRODUCT_STARTER", "pack");
    resetEnvCache();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.resetAllMocks();
    resetEnvCache();
  });

  it("never creates a checkout without the authenticated workspace owner", async () => {
    fixtures.resolve.mockResolvedValueOnce({ user: null, workspace });
    expect((await checkout(checkoutRequest())).status).toBe(401);
    fixtures.resolve.mockResolvedValueOnce({
      user,
      workspace: { ...workspace, ownerUserId: "other" },
    });
    expect((await checkout(checkoutRequest())).status).toBe(401);
    expect(fixtures.fetch).not.toHaveBeenCalled();
  });

  it("ignores a client-supplied workspace and sends only the owner's workspace to checkout", async () => {
    fixtures.resolve.mockResolvedValue({ user, workspace });
    fixtures.fetch.mockResolvedValue(
      Response.json({ id: "session", url: "https://example.org/pay" })
    );
    expect((await checkout(checkoutRequest())).status).toBe(200);
    expect(JSON.parse(fixtures.fetch.mock.calls[0]![1].body).metadata).toEqual({
      workspace_id: workspaceId,
      plan_tier: "starter",
    });
  });

  it("rejects tampering before storage, ignores unconfirmed orders, and requests retries on write failure", async () => {
    expect((await webhook(delivery("order.paid", false))).status).toBe(401);
    expect(await (await webhook(delivery("order.created"))).json()).toMatchObject({
      ignored: true,
    });
    expect(fixtures.transaction).not.toHaveBeenCalled();
    fixtures.transaction.mockRejectedValueOnce(new Error("database down")).mockResolvedValueOnce({
      applied: true,
      duplicate: false,
      workspace: { planTier: "starter" },
    });
    expect((await webhook(delivery("order.paid"))).status).toBe(503);
    expect(await (await webhook(delivery("order.paid"))).json()).toMatchObject({
      applied: true,
      creditsGranted: 5,
      workspaceId,
    });
    expect(fixtures.transaction).toHaveBeenCalledTimes(2);
  });
});
