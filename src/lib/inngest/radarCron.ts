import { and, desc, eq, gt, inArray, isNull, lte, or } from "drizzle-orm";
import type { GetStepTools } from "inngest";
import {
  competitors,
  conversations,
  evidenceItems,
  getDb,
  problemStatements,
  products,
  radarSchedules,
  scans,
  workspaces,
} from "@/db";
import { getPlanEntitlements } from "@/lib/billing/plans";
import { fetchAllSources } from "@/lib/connectors";
import { getEnv } from "@/lib/env";
import {
  checkAndReserveDailyScanSlot,
  recordDailySpendCents,
  runPrefilterPipeline,
  runProgressiveBatchScoring,
} from "@/lib/pipeline";
import {
  buildRadarDigest,
  computeNextRunAt,
  sendRadarEmailViaResend,
  sendRadarSlackWebhook,
  type RadarDigest,
  type RadarEvidenceCandidate,
} from "@/lib/radar";
import { resolveRadarOwnerEmail } from "@/lib/radar/recipient";
import { buildCalibrationModel } from "@/lib/scoring/calibratedRank";
import { inngest, radarRunEventDataSchema } from "@/lib/services/inngest-client";

const RADAR_DELTA_WINDOW_DAYS = 7;

export interface RadarRunSummary {
  scheduleId: string;
  productId: string;
  productName: string;
  skipped?: boolean;
  skipReason?: string;
  leadsCount: number;
  alertsCount: number;
  emailSent: boolean;
  slackSent: boolean;
  nextRunAt: string | null;
}

interface RadarRunInput {
  scheduleId: string;
  productId?: string;
  force?: boolean;
  now?: Date;
}

interface PreparedRadar {
  digest: RadarDigest;
  emailEnabled: boolean;
  slackEnabled: boolean;
  nextRunAt: string;
}

async function prepareRadar(params: RadarRunInput): Promise<RadarRunSummary | PreparedRadar> {
  const db = getDb();
  const now = params.now ?? new Date();

  const [context] = await db
    .select({
      schedule: radarSchedules,
      product: {
        id: products.id,
        name: products.name,
        workspaceId: products.workspaceId,
        inferredIcpJson: products.inferredIcpJson,
      },
      planTier: workspaces.planTier,
      ownerUserId: workspaces.ownerUserId,
    })
    .from(radarSchedules)
    .innerJoin(products, eq(products.id, radarSchedules.productId))
    .innerJoin(workspaces, eq(workspaces.id, products.workspaceId))
    .where(eq(radarSchedules.id, params.scheduleId))
    .limit(1);

  if (!context) throw new Error("Radar schedule not found");
  const { schedule, product, planTier } = context;
  const entitlements = getPlanEntitlements(planTier);
  const skip = (skipReason: string): RadarRunSummary => {
    return {
      scheduleId: schedule.id,
      productId: product.id,
      productName: product.name,
      skipped: true,
      skipReason,
      leadsCount: 0,
      alertsCount: 0,
      emailSent: false,
      slackSent: false,
      nextRunAt: schedule.nextRunAt?.toISOString() ?? null,
    };
  };
  if (!entitlements.weeklyRadar) return skip("Workspace plan does not include Weekly Pain Radar");
  if (params.productId && params.productId !== product.id) return skip("Product mismatch");
  if (!params.force && schedule.nextRunAt && schedule.nextRunAt > now) return skip("Not due");
  if (!schedule.emailEnabled && !schedule.slackWebhookUrl) return skip("No delivery channel");
  if (!schedule.slackWebhookUrl) {
    const env = getEnv();
    if (
      !context.ownerUserId ||
      !env.NEXT_PUBLIC_SUPABASE_URL ||
      !env.SUPABASE_SERVICE_ROLE_KEY ||
      !env.RESEND_API_KEY
    ) {
      return skip("Radar email delivery is not configured");
    }
  }
  const since = new Date(now.getTime() - RADAR_DELTA_WINDOW_DAYS * 86400000);
  if (!params.force && schedule.lastRunAt && schedule.lastRunAt > since) {
    since.setTime(schedule.lastRunAt.getTime());
  }

  const [latestScan] = await db
    .select({ id: scans.id })
    .from(scans)
    .where(and(eq(scans.productId, product.id), inArray(scans.status, ["completed", "partial"])))
    .orderBy(desc(scans.completedAt), desc(scans.createdAt))
    .limit(1);

  const [problemRows, competitorRows] = await Promise.all([
    latestScan
      ? db.select().from(problemStatements).where(eq(problemStatements.scanId, latestScan.id))
      : Promise.resolve([]),
    db.select().from(competitors).where(eq(competitors.productId, product.id)),
  ]);

  const searchPhrases = problemRows.flatMap((p) =>
    p.searchPhrasesJson.length ? p.searchPhrasesJson : [p.statement]
  );
  const radarCandidates: RadarEvidenceCandidate[] = [];

  if (searchPhrases.length > 0 || competitorRows.length > 0) {
    const guard = await checkAndReserveDailyScanSlot({ now });
    if (!guard.allowed) return skip("Daily scan or spend limit reached");
    const fetched = await fetchAllSources({
      searchPhrases: searchPhrases.length > 0 ? searchPhrases : [product.name],
      problemStatements: problemRows.map((p) => ({
        id: p.id,
        statement: p.statement,
        searchPhrases: p.searchPhrasesJson ?? [],
      })),
      competitors: competitorRows.map((c) => ({
        name: c.name,
        url: c.url,
        githubRepo: c.githubRepo,
        trackGraveyard: c.trackGraveyard,
      })),
      sinceDays: RADAR_DELTA_WINDOW_DAYS,
      now,
    });

    if (
      !Object.values(fetched.sourceHealth).some((h) => h.status === "ok" || h.status === "degraded")
    ) {
      throw new Error("No available Radar sources");
    }
    const prefiltered = await runPrefilterPipeline(
      fetched.candidates.filter(
        (c) => new Date(c.publishedAt) > since && new Date(c.publishedAt) <= now
      ),
      {
        now,
        maxCandidates: 20,
      }
    );

    if (prefiltered.candidates.length > 0) {
      const outcomes = await db
        .select({
          source: evidenceItems.source,
          budgetTier: evidenceItems.budgetTier,
          intentType: evidenceItems.intentType,
          status: conversations.status,
        })
        .from(conversations)
        .innerJoin(evidenceItems, eq(conversations.evidenceItemId, evidenceItems.id))
        .where(eq(conversations.workspaceId, product.workspaceId));
      const scored = await runProgressiveBatchScoring(
        prefiltered.candidates,
        {
          productName: product.name,
          icp: product.inferredIcpJson,
          calibrationModel: buildCalibrationModel(outcomes),
          problemStatements: problemRows.map((p) => ({
            id: p.id,
            statement: p.statement,
          })),
          now,
        },
        { batchSize: 20 }
      );
      if (scored.estimatedCostCents > 0)
        await recordDailySpendCents(scored.estimatedCostCents, { now });

      for (let i = 0; i < scored.verified.length; i += 1) {
        const rec = scored.verified[i]!;
        radarCandidates.push({
          id: `radar-${schedule.id}-${i}`,
          source: rec.candidate.source,
          canonicalUrl: rec.candidate.canonicalUrl,
          authorHandle: rec.candidate.authorHandle,
          publishedAt: rec.candidate.publishedAt,
          verifiedQuote: rec.verifiedQuote,
          painScore: rec.painScore,
          budgetTier: rec.budgetTier,
          budgetQuote: rec.budgetQuote,
          intentType: rec.intentType,
          leadRank: rec.leadRank,
          isCompetitorGraveyard: rec.candidate.isCompetitorGraveyard,
        });
      }
    }
  } else if (!latestScan) {
    return skip("No completed scan or competitors");
  }

  if (radarCandidates.length === 0 && latestScan) {
    const recentRows = await db
      .select()
      .from(evidenceItems)
      .where(
        and(
          eq(evidenceItems.scanId, latestScan.id),
          gt(evidenceItems.publishedAt, since),
          lte(evidenceItems.publishedAt, now)
        )
      )
      .orderBy(desc(evidenceItems.leadRank))
      .limit(20);

    for (const row of recentRows) {
      radarCandidates.push({
        id: row.id,
        source: row.source,
        canonicalUrl: row.canonicalUrl,
        authorHandle: row.authorHandle,
        publishedAt: row.publishedAt,
        verifiedQuote: row.verifiedQuote,
        painScore: row.painScore,
        budgetTier: row.budgetTier,
        budgetQuote: row.budgetQuote,
        intentType: row.intentType,
        leadRank: row.leadRank,
      });
    }
  }

  const digest = buildRadarDigest({
    productId: product.id,
    productName: product.name,
    cadence: schedule.cadence,
    candidates: radarCandidates,
    windowDays: RADAR_DELTA_WINDOW_DAYS,
    maxLeads: 5,
    now,
  });

  const nextRunAt =
    schedule.nextRunAt && !params.force
      ? computeNextRunAt(schedule.cadence, schedule.nextRunAt)
      : computeNextRunAt(schedule.cadence, now);
  return {
    digest,
    emailEnabled: schedule.emailEnabled,
    slackEnabled: Boolean(schedule.slackWebhookUrl),
    nextRunAt: (nextRunAt > now
      ? nextRunAt
      : computeNextRunAt(schedule.cadence, now)
    ).toISOString(),
  };
}

export async function runSingleRadarSchedule(
  params: RadarRunInput,
  step: Pick<GetStepTools<typeof inngest>, "run">
): Promise<RadarRunSummary> {
  const prepared = await step.run("prepare-radar", () => prepareRadar(params));
  if (!("digest" in prepared)) return prepared;
  const { digest, nextRunAt } = prepared;
  const { scheduleId } = params;
  const destination = async () => {
    const [row] = await getDb()
      .select({
        ownerUserId: workspaces.ownerUserId,
        planTier: workspaces.planTier,
        emailEnabled: radarSchedules.emailEnabled,
        slackWebhookUrl: radarSchedules.slackWebhookUrl,
      })
      .from(radarSchedules)
      .innerJoin(products, eq(products.id, radarSchedules.productId))
      .innerJoin(workspaces, eq(workspaces.id, products.workspaceId))
      .where(and(eq(radarSchedules.id, scheduleId), eq(products.id, digest.productId)))
      .limit(1);
    return row && getPlanEntitlements(row.planTier).weeklyRadar ? row : null;
  };
  const [email, slack] = await Promise.allSettled([
    prepared.emailEnabled &&
      step.run("deliver-radar-email", async () => {
        const row = await destination();
        if (!row?.emailEnabled) return false;
        const to = await resolveRadarOwnerEmail(row.ownerUserId);
        if (!to) throw new Error("No confirmed Radar owner email");
        const result = await sendRadarEmailViaResend({
          to,
          digest,
          idempotencyKey: `radar/${scheduleId}/${digest.generatedAt}`,
        });
        if (!result.sent) throw new Error("Radar email delivery failed");
        return true;
      }),
    prepared.slackEnabled &&
      step.run("deliver-radar-slack", async () => {
        const row = await destination();
        if (!row?.slackWebhookUrl) return false;
        const result = await sendRadarSlackWebhook(row.slackWebhookUrl, digest);
        if (!result.sent) throw new Error("Radar Slack delivery failed");
        return true;
      }),
  ]);
  const emailSent = email.status === "fulfilled" && email.value;
  const slackSent = slack.status === "fulfilled" && slack.value;
  if (!emailSent && !slackSent) throw new Error("No Radar delivery succeeded");
  await step.run("finalize-radar", async () => {
    await getDb()
      .update(radarSchedules)
      .set({ lastRunAt: new Date(digest.generatedAt), nextRunAt: new Date(nextRunAt) })
      .where(and(eq(radarSchedules.id, scheduleId), eq(radarSchedules.cadence, digest.cadence)));
  });
  return {
    scheduleId,
    productId: digest.productId,
    productName: digest.productName,
    leadsCount: digest.topLeads.length,
    alertsCount: digest.competitorAlerts.length,
    emailSent,
    slackSent,
    nextRunAt,
  };
}

export const radarDispatchFunction = inngest.createFunction(
  {
    id: "radar-dispatch",
    name: "Weekly & Daily Pain Radar Dispatcher",
    retries: 2,
  },
  { cron: "0 * * * *" },
  async ({ step }) => {
    const dueSchedules = await step.run("find-due-radar-schedules", async () => {
      const db = getDb();
      const now = new Date();
      return db
        .select({
          id: radarSchedules.id,
          productId: radarSchedules.productId,
        })
        .from(radarSchedules)
        .innerJoin(products, eq(products.id, radarSchedules.productId))
        .innerJoin(workspaces, eq(workspaces.id, products.workspaceId))
        .where(
          and(
            inArray(workspaces.planTier, ["pro", "agency"]),
            or(isNull(radarSchedules.nextRunAt), lte(radarSchedules.nextRunAt, now))
          )
        );
    });

    if (dueSchedules.length === 0) {
      return { dispatched: 0 };
    }

    await step.sendEvent(
      "fanout-radar-runs",
      dueSchedules.map((row) => ({
        name: "radar/run" as const,
        data: {
          scheduleId: row.id,
          productId: row.productId,
        },
      }))
    );

    return { dispatched: dueSchedules.length };
  }
);

export const radarRunFunction = inngest.createFunction(
  {
    id: "radar-run",
    name: "Run Pain & Competitor Radar Digest",
    singleton: { key: "event.data.scheduleId", mode: "skip" },
    retries: 2,
    concurrency: {
      limit: 3,
    },
  },
  { event: "radar/run" },
  async ({ event, step }) => {
    const payload = radarRunEventDataSchema.parse(event.data);
    return runSingleRadarSchedule(payload, step);
  }
);
