import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  competitors,
  conversations,
  evidenceItems,
  getDb,
  problemStatements,
  radarSchedules,
  scans,
} from "@/db";
import { runSingleRadarSchedule } from "@/lib/inngest/radarCron";
import { resolveRadarOwnerEmail } from "./recipient";
import { publicRadarSchedule, radarChannelError } from "./schedule";

const fixtures = vi.hoisted(() => ({
  lookup: vi.fn(),
  sources: vi.fn(),
  reserve: vi.fn(),
  record: vi.fn(),
  filter: vi.fn(),
  score: vi.fn(),
  fetch: vi.fn(),
  update: vi.fn(),
}));

vi.mock("@/db", async () => ({ ...(await import("@/db/schema")), getDb: vi.fn() }));
vi.mock("@/lib/env", () => ({
  getEnv: () => ({
    NEXT_PUBLIC_SUPABASE_URL: "https://fixture.invalid",
    SUPABASE_SERVICE_ROLE_KEY: "fixture",
    RESEND_API_KEY: "fixture",
  }),
}));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({ auth: { admin: { getUserById: fixtures.lookup } } }),
}));
vi.mock("@/lib/connectors", () => ({ fetchAllSources: fixtures.sources }));
vi.mock("@/lib/pipeline", () => ({
  checkAndReserveDailyScanSlot: fixtures.reserve,
  recordDailySpendCents: fixtures.record,
  runPrefilterPipeline: fixtures.filter,
  runProgressiveBatchScoring: fixtures.score,
}));

const now = new Date("2026-12-15T13:00:00Z");
const webhook = "https://hooks.slack.com/services/T1/B1/fixture";
const owner = {
  id: "owner",
  email: "owner@example.invalid",
  email_confirmed_at: now.toISOString(),
};
const candidate = {
  source: "github",
  publishedAt: "2026-12-15T10:15:00Z",
  canonicalUrl: "https://github.com/fixture/repo/issues/1",
  authorHandle: "fixture",
};
const evidence = {
  verifiedQuote: "We had a price hike yesterday.",
  budgetTier: "active_spend",
  budgetQuote: null,
  leadRank: 93,
  painScore: 5,
  intentType: "seeking_alternative",
};

function setup({
  planTier = "pro",
  nextRunAt = now,
  slackWebhookUrl = null as string | null,
  emailEnabled = true,
} = {}) {
  const schedule = {
    id: "schedule",
    cadence: "daily",
    nextRunAt,
    lastRunAt: new Date("2026-12-14T13:00:00Z"),
    slackWebhookUrl,
    emailEnabled,
  };
  const product = { id: "product", name: "Proof", workspaceId: "workspace" };
  const rows = new Map<unknown, unknown[]>([
    [scans, [{ id: "scan" }]],
    [problemStatements, [{ id: "p", statement: "pricing", searchPhrasesJson: ["price hike"] }]],
    [competitors, []],
    [conversations, []],
    [evidenceItems, []],
  ]);
  const db = {
    select: (fields?: { slackWebhookUrl?: unknown }) => ({
      from: (table: unknown) => {
        if (table === radarSchedules) {
          const row = fields?.slackWebhookUrl
            ? { ownerUserId: owner.id, planTier, emailEnabled, slackWebhookUrl }
            : { schedule, product, planTier, ownerUserId: owner.id };
          return {
            innerJoin() {
              return this;
            },
            where: () => ({ limit: () => [row] }),
          };
        }
        const data = rows.get(table);
        return {
          innerJoin() {
            return this;
          },
          where: () =>
            table === scans || table === evidenceItems
              ? { orderBy: () => ({ limit: () => data }) }
              : data,
        };
      },
    }),
    update: () => ({ set: fixtures.update }),
  };
  vi.mocked(getDb).mockReturnValue(db as unknown as ReturnType<typeof getDb>);
  const step = { run: async (_id: string, work: () => Promise<unknown>) => work() };
  return (force = false) =>
    runSingleRadarSchedule(
      { scheduleId: schedule.id, now, force },
      step as Parameters<typeof runSingleRadarSchedule>[1]
    );
}

describe("durable Radar workflow", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal("fetch", fixtures.fetch);
    fixtures.lookup.mockResolvedValue({ data: { user: owner } });
    fixtures.fetch.mockImplementation(async () => Response.json({ id: "fixture" }));
    fixtures.reserve.mockResolvedValue({ allowed: true });
    fixtures.sources.mockResolvedValue({
      candidates: [candidate, { ...candidate, publishedAt: "2026-12-13T13:00:00Z" }],
      sourceHealth: { github: { status: "ok" } },
    });
    fixtures.filter.mockImplementation(async (candidates) => ({ candidates }));
    fixtures.score.mockResolvedValue({
      verified: [{ ...evidence, candidate }],
      estimatedCostCents: 1,
    });
    fixtures.update.mockReturnValue({ where: vi.fn() });
    return () => {
      vi.unstubAllGlobals();
    };
  });

  it("resolves the owner without an event email and sends only the daily scan delta", async () => {
    const run = setup({ nextRunAt: new Date("2026-12-15T12:33:00Z") });
    expect(await run()).toMatchObject({
      emailSent: true,
      slackSent: false,
      leadsCount: 1,
      alertsCount: 1,
    });
    expect(fixtures.lookup).toHaveBeenCalledWith(owner.id);
    expect(fixtures.sources).toHaveBeenCalledWith(
      expect.objectContaining({ searchPhrases: ["price hike"], sinceDays: 7 })
    );
    expect(fixtures.score).toHaveBeenCalledWith(
      [candidate],
      expect.objectContaining({ calibrationModel: expect.any(Object) }),
      { batchSize: 20 }
    );
    expect(fixtures.record).toHaveBeenCalledWith(1, { now });
    const [url, init] = fixtures.fetch.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    expect(JSON.parse(init.body)).toMatchObject({
      to: [owner.email],
      text: expect.stringContaining(evidence.verifiedQuote),
    });
    expect(init.headers["Idempotency-Key"]).toBe(`radar/schedule/${now.toISOString()}`);
    expect(fixtures.update).toHaveBeenCalledWith({
      lastRunAt: now,
      nextRunAt: new Date("2026-12-16T12:33:00Z"),
    });
  });

  it("ignores stale dispatches and respects a manual seven-day run", async () => {
    const run = setup({ nextRunAt: new Date("2026-12-16T13:00:00Z") });
    expect(await run()).toMatchObject({ skipped: true, skipReason: "Not due" });
    expect(fixtures.reserve).not.toHaveBeenCalled();
    await run(true);
    expect(fixtures.sources).toHaveBeenCalledWith(expect.objectContaining({ sinceDays: 7 }));
    expect(fixtures.filter.mock.calls[0]![0]).toHaveLength(2);
  });

  it("does not scan or dispatch on downgrade or exhausted daily budget", async () => {
    expect((await setup({ planTier: "free" })(true)).skipped).toBe(true);
    fixtures.reserve.mockResolvedValue({ allowed: false });
    expect((await setup()()).skipped).toBe(true);
    expect(fixtures.sources).not.toHaveBeenCalled();
    expect(fixtures.fetch).not.toHaveBeenCalled();
    expect(fixtures.update).not.toHaveBeenCalled();
  });

  it("does not claim success or advance the schedule on provider or source failure", async () => {
    const run = setup();
    fixtures.fetch.mockResolvedValue(new Response(null, { status: 503 }));
    await expect(run()).rejects.toThrow("No Radar delivery succeeded");
    fixtures.sources.mockResolvedValue({
      sourceHealth: { github: { status: "failed" } },
      candidates: [],
    });
    await expect(run()).rejects.toThrow("No available Radar sources");
    expect(fixtures.fetch).toHaveBeenCalledTimes(1);
    expect(fixtures.update).not.toHaveBeenCalled();
  });

  it("still delivers Slack when the owner's address is unconfirmed", async () => {
    fixtures.score.mockResolvedValue({
      verified: [{ ...evidence, candidate, verifiedQuote: "<!channel> price hike" }],
      estimatedCostCents: 1,
    });
    fixtures.lookup.mockResolvedValue({ data: { user: { ...owner, email_confirmed_at: null } } });
    const run = setup({ slackWebhookUrl: webhook });
    expect(await run()).toMatchObject({ emailSent: false, slackSent: true });
    expect(fixtures.fetch).toHaveBeenCalledExactlyOnceWith(
      webhook,
      expect.objectContaining({ redirect: "error" })
    );
    expect(fixtures.update).toHaveBeenCalledOnce();
    expect(fixtures.fetch.mock.calls[0]![1].body).toContain("&lt;!channel&gt; price hike");
  });

  it("rejects an absent or mismatched owner and redacts webhook URLs", async () => {
    expect(await resolveRadarOwnerEmail(null)).toBeNull();
    expect(fixtures.lookup).not.toHaveBeenCalled();
    expect(await resolveRadarOwnerEmail("other")).toBeNull();
    expect(publicRadarSchedule({ slackWebhookUrl: webhook })).toEqual({
      slackWebhookUrl: "configured",
    });
    expect(radarChannelError(false, null, owner.id)).toBeTruthy();
    expect(radarChannelError(true, null, null)).toBeTruthy();
    expect(radarChannelError(false, webhook, null)).toBeNull();
  });
});
