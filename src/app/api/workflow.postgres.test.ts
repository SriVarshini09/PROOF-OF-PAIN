import { eq } from "drizzle-orm";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { getDb, workspaces } from "@/db";
import { inngest, scanRunFunction } from "@/lib/services/inngest";
import { failScanAttempt } from "@/lib/pipeline/scanAttempt";
import { processBillingWebhookEvent } from "@/lib/billing";
import { runSingleRadarSchedule } from "@/lib/inngest/radarCron";
import { POST as schedule } from "./radar/route";
import { PATCH as edit } from "./scans/[id]/problems/route";
import { POST as create } from "./scans/route";
import { POST as launch } from "./scans/[id]/run/route";
import { GET as results } from "./scans/[id]/route";
import { GET as download } from "./scans/[id]/export/route";
import { POST as publish } from "./scans/[id]/dossier/route";
import { GET as dossier } from "./dossiers/[slug]/route";
import { GET as pdf } from "./dossiers/[slug]/pdf/route";
import { POST as track } from "./conversations/route";
import { PATCH as update } from "./conversations/[id]/route";
import { GET as history } from "./workspaces/me/route";
import { GET as callback } from "../auth/callback/route";
import { proxy } from "@/proxy";

const fixture = vi.hoisted(() => ({ userId: crypto.randomUUID(), partial: false }));
vi.mock("@/lib/env", async (importOriginal) => {
  const env = await importOriginal<typeof import("@/lib/env")>();
  return {
    ...env,
    getEnv: () =>
      env.parseEnv({
        NODE_ENV: "test",
        NEXT_PUBLIC_SUPABASE_URL: "https://auth.example.test",
        NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture",
        SUPABASE_SERVICE_ROLE_KEY: "fixture",
        RESEND_API_KEY: "fixture",
      }),
  };
});
vi.mock("@/lib/compliance/urlReader", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/compliance/urlReader")>()),
  readUrlSafely: async (url: string) => ({
    finalUrl: url,
    title: "Payroll",
    markdown: "Automated payroll matching for finance teams.",
  }),
}));
vi.mock("@/lib/connectors", () => ({
  fetchAllSources: async () => ({
    candidates: [
      {
        source: "hacker_news",
        url: "https://news.ycombinator.com/item?id=100",
        canonicalUrl: "https://news.ycombinator.com/item?id=100",
        title: "Ask HN: Payroll alternative?",
        excerpt: "We are paying $99 per month for manual payroll matching and need an alternative.",
        publishedAt: new Date().toISOString(),
        engagementScore: 12,
        isReplyFriendlyThread: true,
        isLockedOrArchivedThread: false,
      },
    ],
    sourceHealth: { hacker_news: { source: "hacker_news", status: "ok", fetchedCount: 1 } },
    sourceHealthMap: {
      exa: fixture.partial ? "failed" : "ok",
      github: fixture.partial ? "failed" : "ok",
      hacker_news: "ok",
      stack_exchange: "ok",
    },
  }),
}));

const url = process.env.TEST_DATABASE_URL;
const request = (cookie = "", body?: object, path = "/", method = body ? "POST" : "GET") =>
  new NextRequest(`https://app.example.test${path}`, {
    method,
    headers: { cookie },
    body: body ? JSON.stringify(body) : undefined,
  });
const context = (id: string) => ({ params: Promise.resolve({ id }) });
const worker = scanRunFunction as unknown as { fn: (args: unknown) => Promise<unknown> };
const step = {
  run: async (_: string, run: () => Promise<unknown>) =>
    JSON.parse(JSON.stringify((await run()) ?? null)),
};
const runWorker = (event: unknown) => worker.fn({ event, step });

describe.skipIf(!url)("local Postgres launch workflow", () => {
  const owned = new Set<string>();
  beforeAll(() => {
    if (!url || new URL(url).hostname !== "127.0.0.1")
      throw new Error("Use a disposable loopback test database");
    vi.stubEnv("DATABASE_URL", url);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const target = new URL(String(input));
        if (target.hostname === "auth.example.test") {
          const user = {
            id: fixture.userId,
            email: "fixture@example.test",
            email_confirmed_at: new Date().toISOString(),
          };
          if (target.pathname.endsWith("/token")) {
            if (target.searchParams.get("grant_type") === "refresh_token") {
              expect(JSON.parse(String(init?.body)).refresh_token).toBe("fixture-refresh");
            } else expect(JSON.parse(String(init?.body)).code_verifier).toBe("fixture-verifier");
            return Response.json({
              access_token: "fixture-access",
              refresh_token: "fixture-refresh",
              expires_in: 3600,
              token_type: "bearer",
              user,
            });
          }
          return Response.json(user);
        }
        return Response.json({});
      })
    );
  });
  afterAll(async () => {
    for (const id of owned) await getDb().delete(workspaces).where(eq(workspaces.id, id));
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  it("claims an anonymous draft, reserves one credit, persists results and publishes a tracked PDF", async () => {
    const send = vi.spyOn(inngest, "send").mockResolvedValue({ ids: ["fixture"] });
    const productUrl = "https://payroll.example.test";
    const first = await create(request("", { url: productUrl }));
    expect(first.status).toBe(201);
    const { scanId, product } = await first.json();
    owned.add(product.workspaceId);
    const visitor = first.cookies.get("pop_visitor_id")!;
    const anon = `${visitor.name}=${visitor.value}`;
    const second = await create(
      request(anon, { description: "Match payroll receipts with invoices automatically." })
    );
    expect(second.status).toBe(201);
    const otherId = (await second.json()).scanId;
    const login = await callback(
      request(
        `${anon}; pop-login-code-verifier=${encodeURIComponent(JSON.stringify("fixture-verifier"))}`,
        undefined,
        "/auth/callback?code=fixture"
      )
    );
    expect(login.headers.get("location")).toContain("/app/history");
    const auth = `pop_sb_access_token=${login.cookies.get("pop_sb_access_token")!.value}`;
    const renewed = await proxy(
      request("pop_sb_refresh_token=fixture-refresh", undefined, "/api/workspaces/me")
    );
    expect(renewed.cookies.get("pop_sb_access_token")?.value).toBe("fixture-access");
    expect((await history(request(anon))).status).toBe(200);
    expect((await (await history(request(anon))).json()).workspace).toBeNull();
    const me = async () => (await history(request(auth))).json();
    expect((await me()).scans).toHaveLength(2);
    expect(
      (
        await edit(
          request(
            auth,
            {
              problems: [
                {
                  statement: "Payroll reconciliation takes too long",
                  searchPhrases: ["payroll alternative"],
                },
              ],
            },
            "/",
            "PATCH"
          ),
          context(scanId)
        )
      ).status
    ).toBe(200);
    const run = (id: string) => launch(request(auth, { forceFresh: true }), context(id));
    send.mockRejectedValueOnce(new Error("fixture offline"));
    expect((await run(scanId)).status).toBe(503);
    expect((await me()).workspace.creditsRemaining).toBe(1);
    const responses = await Promise.all([run(scanId), run(otherId)]);
    expect(responses.map((r) => r.status).sort()).toEqual([202, 402]);
    const id = responses[0]!.status === 202 ? scanId : otherId;
    expect((await me()).workspace.creditsRemaining).toBe(0);
    fixture.partial = true;
    await runWorker(send.mock.calls.at(-1)![0]);
    expect((await (await results(request(auth), context(id))).json()).scan.status).toBe("partial");
    expect((await run(id)).status).toBe(202);
    fixture.partial = false;
    await runWorker(send.mock.calls.at(-1)![0]);
    const snapshot = await (await results(request(auth), context(id))).json();
    expect(snapshot.scan).toMatchObject({ status: "completed", strongCount: 1, fundedCount: 1 });
    expect(snapshot.evidence).toHaveLength(1);
    expect((await run(id)).status).toBe(402);
    for (const format of ["csv", "md"]) {
      const exported = await download(request(auth, undefined, `/?format=${format}`), context(id));
      expect(await exported.text()).toContain("paying $99");
    }
    const saved = await track(request(auth, { evidenceItemId: snapshot.evidence[0].id }));
    expect(saved.status).toBe(201);
    const conversation = (await saved.json()).conversation;
    expect(
      (await update(request(auth, { status: "paid" }, "/", "PATCH"), context(conversation.id)))
        .status
    ).toBe(200);
    const publishRequest = () =>
      publish(request(auth, { isPublic: true, includeTrackerStats: true }), context(id));
    expect((await publishRequest()).status).toBe(402);
    const payment = {
      workspaceId: product.workspaceId,
      provider: "polar",
      planTier: "pro",
      eventId: crypto.randomUUID(),
      paymentId: crypto.randomUUID(),
      subscriptionId: crypto.randomUUID(),
      occurredAt: new Date(),
      eventType: "order.paid",
      creditsToGrant: 20,
    } as const;
    const receipts = await Promise.all(
      [payment, { ...payment, eventId: crypto.randomUUID() }].map((event) =>
        processBillingWebhookEvent(getDb(), event)
      )
    );
    expect(receipts.filter((r) => r.applied)).toHaveLength(1);
    expect((await me()).workspace).toMatchObject({ planTier: "pro", creditsRemaining: 20 });
    const published = await publishRequest();
    expect(published.status).toBe(201);
    const params = { params: Promise.resolve({ slug: (await published.json()).dossier.slug }) };
    const shared = await (await dossier(request(), params)).json();
    expect(shared.trackerStats.paid).toBe(1);
    expect(shared.product.rawHomepageMd).toBeNull();
    expect((await (await pdf(request(), params)).text()).startsWith("%PDF")).toBe(true);
    const refreshes = await Promise.all([run(id), run(id)]);
    expect(refreshes.map((r) => r.status).sort()).toEqual([202, 409]);
    const fresh = refreshes.find((r) => r.status === 202)!;
    const newId = (await fresh.json()).scanId;
    expect(newId).not.toBe(id);
    const event = send.mock.calls.at(-1)![0] as { data: { scanId: string; attemptId: string } };
    await Promise.all([failScanAttempt(event.data), failScanAttempt(event.data)]);
    expect((await me()).workspace.creditsRemaining).toBe(20);
    expect(await runWorker(event)).toEqual({ skipped: true });
    const scheduleResult = await schedule(request(auth, { productId: snapshot.product.id }));
    expect(scheduleResult.status).toBe(201);
    const scheduleId = (await scheduleResult.json()).schedule.id;
    const tools = step as unknown as Parameters<typeof runSingleRadarSchedule>[1];
    expect(await runSingleRadarSchedule({ scheduleId, force: true }, tools)).toMatchObject({
      emailSent: true,
    });
    expect(await runSingleRadarSchedule({ scheduleId }, tools)).toMatchObject({
      skipped: true,
      skipReason: "Not due",
    });
  });
});
