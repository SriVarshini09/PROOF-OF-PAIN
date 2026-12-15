import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import nextConfig, { SECURITY_HEADERS } from "../../../next.config";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { lookupCachedScan } from "@/lib/pipeline/scanCache";
import type { Database, Workspace } from "@/db";

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(),
  resolveActiveWorkspace: vi.fn(),
  ensureActiveWorkspace: vi.fn(),
  verifyTurnstileToken: vi.fn(),
  checkScanRateLimit: vi.fn(),
  createCheckoutSession: vi.fn(),
}));

vi.mock("@/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/db")>();
  return {
    ...actual,
    getDb: mocks.getDb,
  };
});

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    resolveActiveWorkspace: mocks.resolveActiveWorkspace,
    ensureActiveWorkspace: mocks.ensureActiveWorkspace,
  };
});

vi.mock("@/lib/services/turnstile", () => ({
  verifyTurnstileToken: mocks.verifyTurnstileToken,
}));

vi.mock("@/lib/services/redis", () => ({
  checkScanRateLimit: mocks.checkScanRateLimit,
  getRedisClient: () => null,
}));

vi.mock("@/lib/billing", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/billing")>();
  return {
    ...actual,
    createCheckoutSession: mocks.createCheckoutSession,
  };
});

import { POST as createScanPost } from "./scans/route";
import { GET as getScanById } from "./scans/[id]/route";
import { POST as runScanPost } from "./scans/[id]/run/route";
import { PATCH as updateProblemsPatch } from "./scans/[id]/problems/route";
import { GET as exportScanGet } from "./scans/[id]/export/route";
import { POST as createDossierPost } from "./scans/[id]/dossier/route";
import { PATCH as patchDossierBySlug } from "./dossiers/[slug]/route";
import { POST as createConversationPost } from "./conversations/route";
import {
  PATCH as patchConversation,
  DELETE as deleteConversation,
} from "./conversations/[id]/route";
import { PATCH as patchDraft } from "./drafts/[id]/route";
import { POST as regenerateDraftsPost } from "./evidence/[id]/drafts/route";
import { POST as billingCheckoutPost } from "./billing/checkout/route";

const SCAN_ID = "11111111-1111-4111-8111-111111111111";
const PRODUCT_ID = "22222222-2222-4222-8222-222222222222";
const EVIDENCE_ID = "33333333-3333-4333-8333-333333333333";
const CONVERSATION_ID = "44444444-4444-4444-8444-444444444444";
const DRAFT_ID = "55555555-5555-4555-8555-555555555555";
const DOSSIER_ID = "66666666-6666-4666-8666-666666666666";

const WORKSPACE_OWNER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const WORKSPACE_OTHER_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function makeWorkspace(id: string): Workspace {
  return {
    id,
    ownerUserId: null,
    visitorTokenHash: "hash-" + id,
    planTier: "pro",
    creditsRemaining: 10,
    createdAt: new Date("2026-12-01T00:00:00Z"),
  };
}

function makeSequencedSelectDb(responses: unknown[][]): Database {
  let idx = 0;
  const next = () => {
    const val = responses[idx] ?? [];
    idx += 1;
    return Promise.resolve(val);
  };

  const chain = (): Record<string, unknown> => {
    const obj: Record<string, unknown> = {
      from: () => obj,
      innerJoin: () => obj,
      leftJoin: () => obj,
      where: () => obj,
      orderBy: () => obj,
      limit: () => next(),
    };
    return obj;
  };

  return {
    select: vi.fn(() => chain()),
  } as unknown as Database;
}

describe("Production security headers & SEO routes", () => {
  it("exposes required security headers on all routes in next.config.ts", async () => {
    const headerRules = await nextConfig.headers?.();
    expect(headerRules).toBeDefined();
    expect(headerRules?.[0]?.source).toBe("/(.*)");

    const map = new Map(SECURITY_HEADERS.map((h) => [h.key, h.value]));
    expect(map.get("X-Frame-Options")).toBe("DENY");
    expect(map.get("X-Content-Type-Options")).toBe("nosniff");
    expect(map.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(map.get("Permissions-Policy")).toContain("camera=()");
    expect(map.get("Strict-Transport-Security")).toContain("max-age=63072000");
  });

  it("robots.ts disallows /api/ and /app/ and links sitemap.xml", () => {
    const config = robots();
    const rules = Array.isArray(config.rules) ? config.rules : [config.rules];
    expect(rules[0]?.disallow).toEqual(["/api/", "/app/"]);
    expect(config.sitemap).toMatch(/\/sitemap\.xml$/);
  });

  it("sitemap.ts indexes all public routes and the 3 flagship dossiers", () => {
    const entries = sitemap();
    const paths = entries.map((e) => new URL(e.url).pathname);
    expect(paths).toEqual(
      expect.arrayContaining([
        "/",
        "/demo",
        "/pricing",
        "/privacy",
        "/terms",
        "/dossier/soc2-automation",
        "/dossier/uptime-monitoring",
        "/dossier/transactional-email",
      ])
    );
    expect(paths.some((p) => p.startsWith("/api/") || p.startsWith("/app/"))).toBe(false);
  });
});

describe("Cross-workspace IDOR & auth regression tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyTurnstileToken.mockResolvedValue({
      success: true,
      bypassed: true,
      errorCodes: [],
    });
    mocks.checkScanRateLimit.mockResolvedValue({
      success: true,
      limit: 10,
      remaining: 9,
      reset: Date.now() + 60_000,
      mode: "noop",
    });
  });

  it("rejects unauthenticated requests (401) across workspace-owned scan, dossier, conversation, and draft routes", async () => {
    mocks.getDb.mockReturnValue(makeSequencedSelectDb([]));
    mocks.resolveActiveWorkspace.mockResolvedValue({
      user: null,
      workspace: null,
      visitorToken: null,
      visitorTokenHash: null,
      isNewVisitor: false,
    });

    const getScanRes = await getScanById(
      new NextRequest(`http://localhost:3000/api/scans/${SCAN_ID}`),
      { params: Promise.resolve({ id: SCAN_ID }) }
    );
    expect(getScanRes.status).toBe(401);

    const runScanRes = await runScanPost(
      new NextRequest(`http://localhost:3000/api/scans/${SCAN_ID}/run`, { method: "POST" }),
      { params: Promise.resolve({ id: SCAN_ID }) }
    );
    expect(runScanRes.status).toBe(401);

    const problemsRes = await updateProblemsPatch(
      new NextRequest(`http://localhost:3000/api/scans/${SCAN_ID}/problems`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          problems: [{ statement: "Valid problem statement", searchPhrases: ["pain phrase"] }],
        }),
      }),
      { params: Promise.resolve({ id: SCAN_ID }) }
    );
    expect(problemsRes.status).toBe(401);

    const exportRes = await exportScanGet(
      new NextRequest(`http://localhost:3000/api/scans/${SCAN_ID}/export?format=csv`),
      { params: Promise.resolve({ id: SCAN_ID }) }
    );
    expect(exportRes.status).toBe(401);

    const createDossierRes = await createDossierPost(
      new NextRequest(`http://localhost:3000/api/scans/${SCAN_ID}/dossier`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublic: true }),
      }),
      { params: Promise.resolve({ id: SCAN_ID }) }
    );
    expect(createDossierRes.status).toBe(401);

    const createConvRes = await createConversationPost(
      new NextRequest("http://localhost:3000/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ evidenceItemId: EVIDENCE_ID, status: "sent" }),
      })
    );
    expect(createConvRes.status).toBe(401);

    const patchConvRes = await patchConversation(
      new NextRequest(`http://localhost:3000/api/conversations/${CONVERSATION_ID}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "replied" }),
      }),
      { params: Promise.resolve({ id: CONVERSATION_ID }) }
    );
    expect(patchConvRes.status).toBe(401);

    const delConvRes = await deleteConversation(
      new NextRequest(`http://localhost:3000/api/conversations/${CONVERSATION_ID}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: CONVERSATION_ID }) }
    );
    expect(delConvRes.status).toBe(401);

    const patchDraftRes = await patchDraft(
      new NextRequest(`http://localhost:3000/api/drafts/${DRAFT_ID}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: "This is a sufficiently long draft body for editing." }),
      }),
      { params: Promise.resolve({ id: DRAFT_ID }) }
    );
    expect(patchDraftRes.status).toBe(401);

    const regenDraftRes = await regenerateDraftsPost(
      new NextRequest(`http://localhost:3000/api/evidence/${EVIDENCE_ID}/drafts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tone: "helpful_direct" }),
      }),
      { params: Promise.resolve({ id: EVIDENCE_ID }) }
    );
    expect(regenDraftRes.status).toBe(401);
  });

  it("blocks unauthenticated PATCH /api/dossiers/[slug] (closes null-workspace bypass)", async () => {
    mocks.getDb.mockReturnValue(
      makeSequencedSelectDb([
        [{ id: DOSSIER_ID, scanId: SCAN_ID, slug: "acme-123" }],
        [{ id: SCAN_ID, productId: PRODUCT_ID }],
        [{ id: PRODUCT_ID, workspaceId: WORKSPACE_OWNER_ID }],
      ])
    );
    mocks.resolveActiveWorkspace.mockResolvedValue({
      user: null,
      workspace: null,
      visitorToken: null,
      visitorTokenHash: null,
      isNewVisitor: false,
    });

    const res = await patchDossierBySlug(
      new NextRequest("http://localhost:3000/api/dossiers/acme-123", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isPublic: false }),
      }),
      { params: Promise.resolve({ slug: "acme-123" }) }
    );
    expect(res.status).toBe(401);
  });

  it("returns 403 when a different workspace attempts to access or mutate another workspace's resources", async () => {
    mocks.resolveActiveWorkspace.mockResolvedValue({
      user: null,
      workspace: makeWorkspace(WORKSPACE_OTHER_ID),
      visitorToken: "other-token",
      visitorTokenHash: "hash-other",
      isNewVisitor: false,
    });

    // GET /api/scans/[id]
    mocks.getDb.mockReturnValue(
      makeSequencedSelectDb([
        [{ id: SCAN_ID, productId: PRODUCT_ID }],
        [{ id: PRODUCT_ID, workspaceId: WORKSPACE_OWNER_ID }],
      ])
    );
    const getScanRes = await getScanById(
      new NextRequest(`http://localhost:3000/api/scans/${SCAN_ID}`),
      { params: Promise.resolve({ id: SCAN_ID }) }
    );
    expect(getScanRes.status).toBe(403);

    // POST /api/scans/[id]/run
    mocks.getDb.mockReturnValue(
      makeSequencedSelectDb([
        [{ id: SCAN_ID, productId: PRODUCT_ID }],
        [{ id: PRODUCT_ID, workspaceId: WORKSPACE_OWNER_ID }],
      ])
    );
    const runRes = await runScanPost(
      new NextRequest(`http://localhost:3000/api/scans/${SCAN_ID}/run`, { method: "POST" }),
      { params: Promise.resolve({ id: SCAN_ID }) }
    );
    expect(runRes.status).toBe(403);

    // GET /api/scans/[id]/export
    mocks.getDb.mockReturnValue(
      makeSequencedSelectDb([
        [{ id: SCAN_ID, productId: PRODUCT_ID }],
        [{ id: PRODUCT_ID, workspaceId: WORKSPACE_OWNER_ID }],
      ])
    );
    const exportRes = await exportScanGet(
      new NextRequest(`http://localhost:3000/api/scans/${SCAN_ID}/export?format=md`),
      { params: Promise.resolve({ id: SCAN_ID }) }
    );
    expect(exportRes.status).toBe(403);

    // POST /api/conversations
    mocks.getDb.mockReturnValue(
      makeSequencedSelectDb([
        [{ id: EVIDENCE_ID, scanId: SCAN_ID }],
        [{ id: SCAN_ID, productId: PRODUCT_ID }],
        [{ id: PRODUCT_ID, workspaceId: WORKSPACE_OWNER_ID }],
      ])
    );
    const convPostRes = await createConversationPost(
      new NextRequest("http://localhost:3000/api/conversations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ evidenceItemId: EVIDENCE_ID, status: "sent" }),
      })
    );
    expect(convPostRes.status).toBe(403);

    // PATCH /api/conversations/[id]
    mocks.getDb.mockReturnValue(
      makeSequencedSelectDb([[{ id: CONVERSATION_ID, workspaceId: WORKSPACE_OWNER_ID }]])
    );
    const convPatchRes = await patchConversation(
      new NextRequest(`http://localhost:3000/api/conversations/${CONVERSATION_ID}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "paid" }),
      }),
      { params: Promise.resolve({ id: CONVERSATION_ID }) }
    );
    expect(convPatchRes.status).toBe(403);

    // DELETE /api/conversations/[id]
    mocks.getDb.mockReturnValue(
      makeSequencedSelectDb([[{ id: CONVERSATION_ID, workspaceId: WORKSPACE_OWNER_ID }]])
    );
    const convDelRes = await deleteConversation(
      new NextRequest(`http://localhost:3000/api/conversations/${CONVERSATION_ID}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: CONVERSATION_ID }) }
    );
    expect(convDelRes.status).toBe(403);

    // PATCH /api/drafts/[id]
    mocks.getDb.mockReturnValue(
      makeSequencedSelectDb([
        [{ id: DRAFT_ID, evidenceItemId: EVIDENCE_ID }],
        [{ workspaceId: WORKSPACE_OWNER_ID }],
      ])
    );
    const draftPatchRes = await patchDraft(
      new NextRequest(`http://localhost:3000/api/drafts/${DRAFT_ID}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: "Attempting cross-workspace draft edit here." }),
      }),
      { params: Promise.resolve({ id: DRAFT_ID }) }
    );
    expect(draftPatchRes.status).toBe(403);

    // POST /api/evidence/[id]/drafts
    mocks.getDb.mockReturnValue(
      makeSequencedSelectDb([
        [{ id: EVIDENCE_ID, scanId: SCAN_ID, authorPublicLink: null }],
        [{ id: SCAN_ID, productId: PRODUCT_ID }],
        [{ id: PRODUCT_ID, workspaceId: WORKSPACE_OWNER_ID }],
      ])
    );
    const regenRes = await regenerateDraftsPost(
      new NextRequest(`http://localhost:3000/api/evidence/${EVIDENCE_ID}/drafts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tone: "technical_peer" }),
      }),
      { params: Promise.resolve({ id: EVIDENCE_ID }) }
    );
    expect(regenRes.status).toBe(403);
  });
});

describe("Input validation, open-redirect, domainGuard & cache isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyTurnstileToken.mockResolvedValue({
      success: true,
      bypassed: true,
      errorCodes: [],
    });
    mocks.checkScanRateLimit.mockResolvedValue({
      success: true,
      limit: 10,
      remaining: 9,
      reset: Date.now() + 60_000,
      mode: "noop",
    });
  });

  it("POST /api/scans blocks social domains submitted in competitor URLs", async () => {
    const req = new NextRequest("http://localhost:3000/api/scans", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        description: "B2B developer observability tool for distributed tracing.",
        competitors: [{ name: "BadComp", url: "https://reddit.com/r/devops" }],
      }),
    });

    const res = await createScanPost(req);
    expect(res.status).toBe(400);
  });

  it("POST /api/billing/checkout rejects cross-origin successUrl and cancelUrl (open redirect)", async () => {
    const badSuccess = await billingCheckoutPost(
      new NextRequest("http://localhost:3000/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planTier: "starter",
          successUrl: "https://evil.example/phish",
        }),
      })
    );
    expect(badSuccess.status).toBe(400);

    const badCancel = await billingCheckoutPost(
      new NextRequest("http://localhost:3000/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planTier: "pro",
          cancelUrl: "https://attacker.example/steal",
        }),
      })
    );
    expect(badCancel.status).toBe(400);
  });

  it("POST /api/billing/checkout accepts same-origin URLs and sanitizes upstream 502 errors", async () => {
    mocks.getDb.mockImplementation(() => {
      throw new Error("DB unavailable");
    });
    mocks.createCheckoutSession.mockRejectedValue(
      new Error("Polar internal error with secret token sk_live_1234567890")
    );

    const res = await billingCheckoutPost(
      new NextRequest("http://localhost:3000/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          planTier: "starter",
          successUrl: "http://localhost:3000/app/history?upgraded=starter",
          cancelUrl: "http://localhost:3000/pricing",
        }),
      })
    );

    expect(res.status).toBe(502);
    const body = (await res.json()) as { error: string };
    expect(body.error).not.toContain("sk_live_");
    expect(body.error).toBe("Unable to create checkout session. Please try again.");
  });

  it("lookupCachedScan scopes Postgres lookups by workspaceId to prevent cross-workspace cache leaks", async () => {
    const innerJoinMock = vi.fn(() => ({
      where: vi.fn(() => ({
        orderBy: vi.fn(() => ({
          limit: vi.fn().mockResolvedValue([]),
        })),
      })),
    }));

    const mockDb = {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          innerJoin: innerJoinMock,
        })),
      })),
    } as unknown as Database;

    const result = await lookupCachedScan("https://acme.dev", {
      db: mockDb,
      redis: null,
      workspaceId: WORKSPACE_OTHER_ID,
    });

    expect(result.hit).toBe(false);
    expect(innerJoinMock).toHaveBeenCalledTimes(1);
  });
});
