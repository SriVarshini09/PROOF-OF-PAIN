import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({
  getDb: vi.fn(),
  products: {
    id: "id",
    workspaceId: "workspace_id",
    name: "name",
    canonicalUrl: "canonical_url",
    createdAt: "created_at",
  },
  radarSchedules: {
    id: "id",
    productId: "product_id",
    cadence: "cadence",
    emailEnabled: "email_enabled",
    slackWebhookUrl: "slack_webhook_url",
    lastRunAt: "last_run_at",
    nextRunAt: "next_run_at",
  },
}));

vi.mock("@/lib/auth", () => ({
  resolveActiveWorkspace: vi.fn(),
}));

import { getDb } from "@/db";
import { resolveActiveWorkspace } from "@/lib/auth";
import { POST as createRadarPost } from "@/app/api/radar/route";
import { PATCH as patchRadar, DELETE as deleteRadar } from "@/app/api/radar/[id]/route";
import {
  buildRadarDigest,
  buildSlackBlockKitPayload,
  computeNextRunAt,
  renderRadarEmailHtml,
  sendRadarEmailViaResend,
  sendRadarSlackWebhook,
  validateSlackWebhookUrl,
} from "./index";

describe("Weekly Pain & Competitor Radar", () => {
  const now = new Date("2026-12-14T12:00:00.000Z");

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("computes weekly (+7d) and daily (+1d) nextRunAt timestamps", () => {
    expect(computeNextRunAt("weekly", now).toISOString()).toBe("2026-12-21T12:00:00.000Z");
    expect(computeNextRunAt("daily", now).toISOString()).toBe("2026-12-15T12:00:00.000Z");
  });

  it("enforces SSRF-safe Slack webhook validation", () => {
    expect(
      validateSlackWebhookUrl("https://hooks.slack.com/services/T12345678/B12345678/abcdef123456")
        .valid
    ).toBe(true);
    expect(validateSlackWebhookUrl("http://hooks.slack.com/services/T1/B1/abc").valid).toBe(false);
    expect(validateSlackWebhookUrl("https://127.0.0.1/services/T1/B1/abc").valid).toBe(false);
    expect(validateSlackWebhookUrl("https://evil.example.com/services/T1/B1/abc").valid).toBe(
      false
    );
    expect(validateSlackWebhookUrl("https://hooks.slack.com/not-a-service").valid).toBe(false);
  });

  it("builds a 7-day delta digest with top leads and graveyard/pricing-shock alerts", () => {
    const digest = buildRadarDigest({
      productId: "prod-1",
      productName: "AuditPulse",
      cadence: "weekly",
      now,
      maxLeads: 3,
      candidates: [
        {
          id: "fresh-1",
          source: "hacker_news",
          canonicalUrl: "https://news.ycombinator.com/item?id=1",
          authorHandle: "cto_1",
          publishedAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
          verifiedQuote: "Paying $18k/yr after a 35% renewal uplift on Vanta.",
          painScore: 5,
          budgetTier: "active_spend",
          budgetQuote: "35% renewal uplift on Vanta",
          intentType: "seeking_alternative",
          leadRank: 95,
          competitorName: "Vanta",
        },
        {
          id: "fresh-2",
          source: "github",
          canonicalUrl: "https://github.com/org/repo/issues/99",
          authorHandle: "sre_2",
          publishedAt: new Date(now.getTime() - 4 * 24 * 60 * 60 * 1000),
          verifiedQuote: "GitHub Actions sync marked wontfix for 5 months.",
          painScore: 5,
          budgetTier: "workaround",
          budgetQuote: "audit deadline next month",
          intentType: "seeking_alternative",
          leadRank: 89,
          isCompetitorGraveyard: true,
          competitorName: "Drata",
        },
        {
          id: "stale-old",
          source: "hacker_news",
          canonicalUrl: "https://news.ycombinator.com/item?id=2",
          authorHandle: "old_user",
          publishedAt: new Date(now.getTime() - 20 * 24 * 60 * 60 * 1000),
          verifiedQuote: "This is older than 7 days and must be excluded.",
          painScore: 5,
          budgetTier: "active_spend",
          budgetQuote: "$20k/yr",
          intentType: "seeking_alternative",
          leadRank: 99,
        },
      ],
    });

    expect(digest.totalFreshCandidates).toBe(2);
    expect(digest.topLeads.map((l) => l.id)).toEqual(["fresh-1", "fresh-2"]);
    expect(digest.competitorAlerts).toHaveLength(2);
    expect(digest.competitorAlerts[0]!.alertType).toBe("pricing_shock");
    expect(digest.competitorAlerts[1]!.alertType).toBe("graveyard");

    const email = renderRadarEmailHtml(digest, "https://proofofpain.com");
    expect(email.subject).toContain("AuditPulse");
    expect(email.html).toContain("35% renewal uplift");
    expect(email.html).toContain("ABANDONED ISSUE GRAVEYARD");

    const slack = buildSlackBlockKitPayload(digest, "https://proofofpain.com");
    expect(slack.blocks.length).toBeGreaterThanOrEqual(5);
    expect(slack.text).toContain("2 fresh leads");
  });

  it("dispatches Resend email and Slack webhook cleanly with mocked fetch", async () => {
    const digest = buildRadarDigest({
      productId: "prod-1",
      productName: "AuditPulse",
      cadence: "weekly",
      now,
      candidates: [],
    });

    // Unconfigured Resend skips cleanly
    const skipped = await sendRadarEmailViaResend(
      { to: "founder@example.com", digest },
      { env: { RESEND_API_KEY: undefined } }
    );
    expect(skipped.skipped).toBe(true);
    expect(skipped.sent).toBe(false);

    // Configured Resend sends via fetch
    const mockFetch = vi
      .fn()
      .mockImplementation(() => new Response(JSON.stringify({ id: "email_123" }), { status: 200 }));
    const sentEmail = await sendRadarEmailViaResend(
      { to: "founder@example.com", digest },
      {
        env: { RESEND_API_KEY: "re_test_key" },
        fetchImpl: mockFetch as unknown as typeof fetch,
      }
    );
    expect(sentEmail.sent).toBe(true);
    expect(sentEmail.messageId).toBe("email_123");

    // Slack rejects SSRF URL without calling fetch
    const badSlack = await sendRadarSlackWebhook("http://127.0.0.1/hook", digest, {
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(badSlack.sent).toBe(false);
    expect(badSlack.skipped).toBe(true);

    // Valid Slack webhook sends Block Kit payload
    const goodSlack = await sendRadarSlackWebhook(
      "https://hooks.slack.com/services/T111/B222/secret333",
      digest,
      { fetchImpl: mockFetch as unknown as typeof fetch }
    );
    expect(goodSlack.sent).toBe(true);
    expect(goodSlack.status).toBe(200);
  });

  it("gates POST /api/radar to Growth/Studio plans (402) and rejects invalid Slack URLs (400)", async () => {
    vi.mocked(getDb).mockReturnValue({} as ReturnType<typeof getDb>);
    vi.mocked(resolveActiveWorkspace).mockResolvedValue({
      user: null,
      workspace: {
        id: "11111111-1111-4111-8111-111111111111",
        ownerUserId: null,
        visitorTokenHash: "hash",
        planTier: "starter",
        creditsRemaining: 5,
        createdAt: now,
      },
      visitorToken: null,
      visitorTokenHash: null,
      isNewVisitor: false,
    });

    // Invalid Slack webhook -> 400
    const badSlackReq = new NextRequest("http://localhost:3000/api/radar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productId: "22222222-2222-4222-8222-222222222222",
        cadence: "weekly",
        slackWebhookUrl: "https://127.0.0.1/services/T1/B1/x",
      }),
    });
    const badSlackRes = await createRadarPost(badSlackReq);
    expect(badSlackRes.status).toBe(400);

    // Starter tier -> 402 upgrade required
    const upgradeReq = new NextRequest("http://localhost:3000/api/radar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productId: "22222222-2222-4222-8222-222222222222",
        cadence: "weekly",
        emailEnabled: true,
      }),
    });
    const upgradeRes = await createRadarPost(upgradeReq);
    expect(upgradeRes.status).toBe(402);

    // Invalid UUID on PATCH/DELETE -> 400
    const badPatch = await patchRadar(
      new NextRequest("http://localhost:3000/api/radar/not-uuid", {
        method: "PATCH",
        body: JSON.stringify({ cadence: "daily" }),
      }),
      { params: Promise.resolve({ id: "not-uuid" }) }
    );
    expect(badPatch.status).toBe(400);

    const badDelete = await deleteRadar(
      new NextRequest("http://localhost:3000/api/radar/not-uuid", { method: "DELETE" }),
      { params: Promise.resolve({ id: "not-uuid" }) }
    );
    expect(badDelete.status).toBe(400);
  });
});
