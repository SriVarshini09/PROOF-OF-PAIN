import { desc, eq, isNull, lte, or } from "drizzle-orm";
import {
  competitors,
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
import { runPrefilterPipeline, runProgressiveBatchScoring } from "@/lib/pipeline";
import {
  buildRadarDigest,
  computeNextRunAt,
  sendRadarEmailViaResend,
  sendRadarSlackWebhook,
  type RadarEvidenceCandidate,
} from "@/lib/radar";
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

export async function runSingleRadarSchedule(params: {
  scheduleId: string;
  recipientEmail?: string;
  now?: Date;
}): Promise<RadarRunSummary> {
  const db = getDb();
  const now = params.now ?? new Date();

  const [schedule] = await db
    .select()
    .from(radarSchedules)
    .where(eq(radarSchedules.id, params.scheduleId))
    .limit(1);

  if (!schedule) {
    throw new Error(`Radar schedule not found: ${params.scheduleId}`);
  }

  const [product] = await db
    .select()
    .from(products)
    .where(eq(products.id, schedule.productId))
    .limit(1);

  if (!product) {
    throw new Error(`Product not found for radar schedule: ${schedule.productId}`);
  }

  const [workspace] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, product.workspaceId))
    .limit(1);

  const entitlements = getPlanEntitlements(workspace?.planTier ?? "free");
  if (!entitlements.weeklyRadar) {
    return {
      scheduleId: schedule.id,
      productId: product.id,
      productName: product.name,
      skipped: true,
      skipReason: "Workspace plan does not include Weekly Pain Radar",
      leadsCount: 0,
      alertsCount: 0,
      emailSent: false,
      slackSent: false,
      nextRunAt: schedule.nextRunAt?.toISOString() ?? null,
    };
  }

  const [latestScan] = await db
    .select()
    .from(scans)
    .where(eq(scans.productId, product.id))
    .orderBy(desc(scans.createdAt))
    .limit(1);

  const [problemRows, competitorRows] = await Promise.all([
    latestScan
      ? db.select().from(problemStatements).where(eq(problemStatements.scanId, latestScan.id))
      : Promise.resolve([]),
    db.select().from(competitors).where(eq(competitors.productId, product.id)),
  ]);

  const searchPhrases = problemRows.flatMap((p) => p.searchPhrasesJson ?? []);
  const radarCandidates: RadarEvidenceCandidate[] = [];

  if (searchPhrases.length > 0 || competitorRows.length > 0) {
    try {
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

      const prefiltered = await runPrefilterPipeline(fetched.candidates, {
        now,
        maxCandidates: 20,
      });

      if (prefiltered.candidates.length > 0) {
        const scored = await runProgressiveBatchScoring(
          prefiltered.candidates,
          {
            productName: product.name,
            icp: product.inferredIcpJson,
            problemStatements: problemRows.map((p) => ({
              id: p.id,
              statement: p.statement,
            })),
            now,
          },
          { batchSize: 20 }
        );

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
    } catch {
      // Fall back to recent persisted evidence from latest scan if live fetch fails
    }
  }

  if (radarCandidates.length === 0 && latestScan) {
    const recentRows = await db
      .select()
      .from(evidenceItems)
      .where(eq(evidenceItems.scanId, latestScan.id))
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

  let emailSent = false;
  if (schedule.emailEnabled && params.recipientEmail) {
    const emailResult = await sendRadarEmailViaResend({
      to: params.recipientEmail,
      digest,
    });
    emailSent = emailResult.sent;
  }

  let slackSent = false;
  if (schedule.slackWebhookUrl) {
    const slackResult = await sendRadarSlackWebhook(schedule.slackWebhookUrl, digest);
    slackSent = slackResult.sent;
  }

  const nextRunAt = computeNextRunAt(schedule.cadence, now);
  await db
    .update(radarSchedules)
    .set({
      lastRunAt: now,
      nextRunAt,
    })
    .where(eq(radarSchedules.id, schedule.id));

  return {
    scheduleId: schedule.id,
    productId: product.id,
    productName: product.name,
    leadsCount: digest.topLeads.length,
    alertsCount: digest.competitorAlerts.length,
    emailSent,
    slackSent,
    nextRunAt: nextRunAt.toISOString(),
  };
}

export const radarDispatchFunction = inngest.createFunction(
  {
    id: "radar-dispatch",
    name: "Weekly & Daily Pain Radar Dispatcher",
    retries: 2,
  },
  { cron: "0 13 * * *" },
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
        .where(or(isNull(radarSchedules.nextRunAt), lte(radarSchedules.nextRunAt, now)));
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
    retries: 2,
    concurrency: {
      limit: 3,
    },
  },
  { event: "radar/run" },
  async ({ event, step }) => {
    const payload = radarRunEventDataSchema.parse(event.data);
    return step.run("execute-radar-schedule", async () => {
      return runSingleRadarSchedule({
        scheduleId: payload.scheduleId,
        recipientEmail: payload.recipientEmail,
      });
    });
  }
);
