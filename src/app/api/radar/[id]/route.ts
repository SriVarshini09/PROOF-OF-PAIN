import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, products, radarSchedules } from "@/db";
import { resolveActiveWorkspace } from "@/lib/auth";
import { getPlanEntitlements } from "@/lib/billing";
import {
  computeNextRunAt,
  publicRadarSchedule,
  radarChannelError,
  validateSlackWebhookUrl,
} from "@/lib/radar";
import { inngest } from "@/lib/services/inngest-client";
import { uuidParamSchema } from "@/lib/validation/scanSchemas";

const patchRadarSchema = z
  .object({
    cadence: z.enum(["weekly", "daily"]).optional(),
    emailEnabled: z.boolean().optional(),
    slackWebhookUrl: z.string().trim().nullable().optional(),
    triggerNow: z.boolean().optional(),
  })
  .refine(
    (v) =>
      v.cadence !== undefined ||
      v.emailEnabled !== undefined ||
      v.slackWebhookUrl !== undefined ||
      v.triggerNow === true,
    { message: "Provide at least one field to update or triggerNow: true" }
  );

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const parsedId = uuidParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Invalid radar schedule ID" }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = patchRadarSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Validation failed",
        issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
      { status: 400 }
    );
  }

  let normalizedSlackUrl: string | null | undefined = undefined;
  if (parsed.data.slackWebhookUrl !== undefined) {
    if (parsed.data.slackWebhookUrl === null || parsed.data.slackWebhookUrl === "") {
      normalizedSlackUrl = null;
    } else {
      const check = validateSlackWebhookUrl(parsed.data.slackWebhookUrl);
      if (!check.valid || !check.normalizedUrl) {
        return NextResponse.json(
          { error: check.reason ?? "Invalid Slack webhook URL" },
          { status: 400 }
        );
      }
      normalizedSlackUrl = check.normalizedUrl;
    }
  }

  const db = getDb();
  const ctx = await resolveActiveWorkspace(request, db);
  const ws = ctx.workspace;
  if (!ws || (ws.ownerUserId && ctx.user?.id !== ws.ownerUserId)) {
    return NextResponse.json({ error: "Workspace not found" }, { status: 401 });
  }

  const entitlements = getPlanEntitlements(ws.planTier);
  if (!entitlements.weeklyRadar) {
    return NextResponse.json(
      {
        error:
          "Weekly Pain & Competitor Radar requires Growth / Radar ($49/mo) or Studio / Agency ($149/mo).",
        requiresUpgrade: true,
      },
      { status: 402 }
    );
  }

  const [existing] = await db
    .select({
      schedule: radarSchedules,
      productWorkspaceId: products.workspaceId,
      productName: products.name,
      canonicalUrl: products.canonicalUrl,
    })
    .from(radarSchedules)
    .innerJoin(products, eq(radarSchedules.productId, products.id))
    .where(eq(radarSchedules.id, parsedId.data))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Radar schedule not found" }, { status: 404 });
  }

  if (existing.productWorkspaceId !== ws.id) {
    return NextResponse.json(
      { error: "Not authorized to modify this radar schedule" },
      { status: 403 }
    );
  }

  const error = radarChannelError(
    parsed.data.emailEnabled ?? existing.schedule.emailEnabled,
    normalizedSlackUrl === undefined ? existing.schedule.slackWebhookUrl : normalizedSlackUrl,
    ws.ownerUserId
  );
  if (error) return NextResponse.json({ error }, { status: 400 });

  let updatedSchedule = existing.schedule;
  const updateSet: Partial<typeof radarSchedules.$inferInsert> = {};

  if (parsed.data.cadence !== undefined) {
    updateSet.cadence = parsed.data.cadence;
    updateSet.nextRunAt = computeNextRunAt(parsed.data.cadence);
  }
  if (parsed.data.emailEnabled !== undefined) {
    updateSet.emailEnabled = parsed.data.emailEnabled;
  }
  if (normalizedSlackUrl !== undefined) {
    updateSet.slackWebhookUrl = normalizedSlackUrl;
  }

  if (Object.keys(updateSet).length > 0) {
    const [updated] = await db
      .update(radarSchedules)
      .set(updateSet)
      .where(eq(radarSchedules.id, existing.schedule.id))
      .returning();
    if (!updated) return NextResponse.json({ error: "Radar schedule not found" }, { status: 404 });
    updatedSchedule = updated;
  }

  let triggeredEventIds: string[] | null = null;
  if (parsed.data.triggerNow) {
    try {
      const sent = await inngest.send({
        id: `radar-manual/${updatedSchedule.id}/${Math.floor(Date.now() / 60000)}`,
        name: "radar/run",
        data: {
          scheduleId: updatedSchedule.id,
          productId: updatedSchedule.productId,
          force: true,
        },
      });
      triggeredEventIds = sent.ids;
    } catch {
      return NextResponse.json(
        { error: "Could not queue Radar delivery. Please retry." },
        { status: 503 }
      );
    }
  }

  return NextResponse.json({
    schedule: {
      ...publicRadarSchedule(updatedSchedule),
      productName: existing.productName,
      canonicalUrl: existing.canonicalUrl,
    },
    triggeredEventIds,
  });
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const parsedId = uuidParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Invalid radar schedule ID" }, { status: 400 });
  }

  const db = getDb();
  const ctx = await resolveActiveWorkspace(request, db);
  const ws = ctx.workspace;
  if (!ws || (ws.ownerUserId && ctx.user?.id !== ws.ownerUserId)) {
    return NextResponse.json({ error: "Workspace not found" }, { status: 401 });
  }

  const [existing] = await db
    .select({
      id: radarSchedules.id,
      productWorkspaceId: products.workspaceId,
    })
    .from(radarSchedules)
    .innerJoin(products, eq(radarSchedules.productId, products.id))
    .where(eq(radarSchedules.id, parsedId.data))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Radar schedule not found" }, { status: 404 });
  }

  if (existing.productWorkspaceId !== ws.id) {
    return NextResponse.json(
      { error: "Not authorized to delete this radar schedule" },
      { status: 403 }
    );
  }

  await db.delete(radarSchedules).where(eq(radarSchedules.id, existing.id));

  return NextResponse.json({ deleted: true, id: existing.id });
}
