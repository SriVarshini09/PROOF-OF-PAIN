import { NextRequest, NextResponse } from "next/server";
import { and, desc, eq } from "drizzle-orm";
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

const createRadarSchema = z.object({
  productId: z.string().uuid(),
  cadence: z.enum(["weekly", "daily"]).default("weekly"),
  emailEnabled: z.boolean().default(true),
  slackWebhookUrl: z.string().trim().optional().nullable(),
});

export async function GET(request: NextRequest) {
  const db = getDb();
  const ctx = await resolveActiveWorkspace(request, db);
  const ws = ctx.workspace;

  if (!ws || (ws.ownerUserId && ctx.user?.id !== ws.ownerUserId)) {
    return NextResponse.json({
      planTier: "free",
      weeklyRadarEnabled: false,
      schedules: [],
      products: [],
    });
  }

  const entitlements = getPlanEntitlements(ws.planTier);
  const [workspaceProducts, scheduleRows] = await Promise.all([
    db
      .select({
        id: products.id,
        name: products.name,
        canonicalUrl: products.canonicalUrl,
        createdAt: products.createdAt,
      })
      .from(products)
      .where(eq(products.workspaceId, ws.id))
      .orderBy(desc(products.createdAt)),
    db
      .select({
        id: radarSchedules.id,
        productId: radarSchedules.productId,
        productName: products.name,
        canonicalUrl: products.canonicalUrl,
        cadence: radarSchedules.cadence,
        emailEnabled: radarSchedules.emailEnabled,
        slackWebhookUrl: radarSchedules.slackWebhookUrl,
        lastRunAt: radarSchedules.lastRunAt,
        nextRunAt: radarSchedules.nextRunAt,
      })
      .from(radarSchedules)
      .innerJoin(products, eq(radarSchedules.productId, products.id))
      .where(eq(products.workspaceId, ws.id))
      .orderBy(desc(radarSchedules.nextRunAt)),
  ]);

  return NextResponse.json({
    planTier: ws.planTier,
    weeklyRadarEnabled: entitlements.weeklyRadar,
    schedules: scheduleRows.map(publicRadarSchedule),
    products: workspaceProducts,
  });
}

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = createRadarSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Validation failed",
        issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
      { status: 400 }
    );
  }

  let normalizedSlackUrl: string | null = null;
  if (parsed.data.slackWebhookUrl && parsed.data.slackWebhookUrl.length > 0) {
    const slackCheck = validateSlackWebhookUrl(parsed.data.slackWebhookUrl);
    if (!slackCheck.valid || !slackCheck.normalizedUrl) {
      return NextResponse.json(
        { error: slackCheck.reason ?? "Invalid Slack webhook URL" },
        { status: 400 }
      );
    }
    normalizedSlackUrl = slackCheck.normalizedUrl;
  }

  const db = getDb();
  const ctx = await resolveActiveWorkspace(request, db);
  const ws = ctx.workspace;
  if (!ws || (ws.ownerUserId && ctx.user?.id !== ws.ownerUserId)) {
    return NextResponse.json(
      { error: "Workspace not found. Run a scan or sign in first." },
      { status: 401 }
    );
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

  const error = radarChannelError(parsed.data.emailEnabled, normalizedSlackUrl, ws.ownerUserId);
  if (error) return NextResponse.json({ error }, { status: 400 });

  const [product] = await db
    .select()
    .from(products)
    .where(and(eq(products.id, parsed.data.productId), eq(products.workspaceId, ws.id)))
    .limit(1);

  if (!product) {
    return NextResponse.json({ error: "Product not found in active workspace" }, { status: 404 });
  }

  const nextRunAt = computeNextRunAt(parsed.data.cadence);
  const [created] = await db
    .insert(radarSchedules)
    .values({
      productId: product.id,
      cadence: parsed.data.cadence,
      emailEnabled: parsed.data.emailEnabled,
      slackWebhookUrl: normalizedSlackUrl,
      nextRunAt,
    })
    .returning();

  if (!created)
    return NextResponse.json({ error: "Could not create Radar schedule" }, { status: 500 });
  return NextResponse.json(
    {
      schedule: {
        ...publicRadarSchedule(created),
        productName: product.name,
        canonicalUrl: product.canonicalUrl,
      },
    },
    { status: 201 }
  );
}
