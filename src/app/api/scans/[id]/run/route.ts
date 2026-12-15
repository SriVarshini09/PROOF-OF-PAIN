import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, problemStatements, products, scans, workspaces } from "@/db";
import { resolveActiveWorkspace } from "@/lib/auth";
import {
  checkAndReserveDailyScanSlot,
  invalidateScanCache,
  isCacheableCanonicalUrl,
  lookupCachedScan,
} from "@/lib/pipeline";
import { inngest } from "@/lib/services/inngest";
import { uuidParamSchema } from "@/lib/validation/scanSchemas";

const runScanBodySchema = z
  .object({
    forceFresh: z.boolean().optional().default(false),
  })
  .optional();

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const parsedId = uuidParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Invalid scan ID" }, { status: 400 });
  }

  let forceFresh = false;
  try {
    const raw = await request.json();
    const parsedBody = runScanBodySchema.safeParse(raw);
    if (parsedBody.success && parsedBody.data) {
      forceFresh = parsedBody.data.forceFresh;
    }
  } catch {
    // Empty body is valid
  }

  const db = getDb();
  const workspaceCtx = await resolveActiveWorkspace(request, db);
  if (!workspaceCtx.workspace) {
    return NextResponse.json({ error: "Workspace session required" }, { status: 401 });
  }

  const [scanRow] = await db.select().from(scans).where(eq(scans.id, parsedId.data)).limit(1);
  if (!scanRow) {
    return NextResponse.json({ error: "Scan not found" }, { status: 404 });
  }

  const [productRow] = await db
    .select()
    .from(products)
    .where(eq(products.id, scanRow.productId))
    .limit(1);
  if (!productRow) {
    return NextResponse.json({ error: "Product not found for scan" }, { status: 404 });
  }
  if (productRow.workspaceId !== workspaceCtx.workspace.id) {
    return NextResponse.json({ error: "Not authorized to run this scan" }, { status: 403 });
  }

  const problems = await db
    .select()
    .from(problemStatements)
    .where(eq(problemStatements.scanId, scanRow.id));
  if (problems.length === 0) {
    return NextResponse.json(
      { error: "Add at least one problem statement before running the scan" },
      { status: 400 }
    );
  }

  // Check 24h canonical URL cache unless forceFresh is explicitly set
  if (!forceFresh && isCacheableCanonicalUrl(productRow.canonicalUrl)) {
    const cacheLookup = await lookupCachedScan(productRow.canonicalUrl, {
      db,
      excludeScanId: scanRow.id,
      workspaceId: productRow.workspaceId,
    });
    if (cacheLookup.hit) {
      return NextResponse.json(
        {
          scanId: cacheLookup.scanId,
          status: "completed",
          cached: true,
          cacheSource: cacheLookup.source,
          completedAt: cacheLookup.completedAt.toISOString(),
        },
        { status: 200 }
      );
    }
  } else if (forceFresh && isCacheableCanonicalUrl(productRow.canonicalUrl)) {
    await invalidateScanCache(productRow.canonicalUrl, { workspaceId: productRow.workspaceId });
  }

  // Enforce global daily scan cap & AI spend ceiling before launching a fresh scan
  const spendGuard = await checkAndReserveDailyScanSlot({ scanId: scanRow.id });
  if (!spendGuard.allowed) {
    return NextResponse.json(
      {
        error:
          spendGuard.reason ?? "Global daily scan capacity reached. Please try again tomorrow.",
        retryAfterSeconds: spendGuard.retryAfterSeconds,
        dailyCapReached: true,
      },
      {
        status: spendGuard.statusCode,
        headers: {
          "Retry-After": String(spendGuard.retryAfterSeconds),
        },
      }
    );
  }

  // Deduct 1 credit when launching a fresh non-partial scan (partial retries are always free)
  const isFreePartialRetry = scanRow.status === "partial" || scanRow.isPartial;
  if (!isFreePartialRetry && scanRow.status === "draft") {
    await db
      .update(workspaces)
      .set({
        creditsRemaining: sql`GREATEST(${workspaces.creditsRemaining} - 1, 0)`,
      })
      .where(eq(workspaces.id, productRow.workspaceId));
  }

  await db
    .update(scans)
    .set({
      status: "queued",
      isPartial: false,
      verdict: null,
      completedAt: null,
    })
    .where(eq(scans.id, scanRow.id));

  const sent = await inngest.send({
    name: "scan/run",
    data: {
      scanId: scanRow.id,
      productId: productRow.id,
      canonicalUrl: productRow.canonicalUrl,
    },
  });

  return NextResponse.json(
    {
      scanId: scanRow.id,
      status: "queued",
      cached: false,
      forceFresh,
      eventIds: sent.ids,
    },
    { status: 202 }
  );
}
