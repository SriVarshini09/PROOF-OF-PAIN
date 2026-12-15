import { NextRequest, NextResponse } from "next/server";
import { and, eq, gt, inArray, sql } from "drizzle-orm";
import { failScanAttempt } from "@/lib/pipeline/scanAttempt";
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

  if (
    scanRow.status === "running" ||
    scanRow.status === "queued" ||
    (scanRow.status === "completed" && !forceFresh)
  ) {
    return NextResponse.json({
      scanId: scanRow.id,
      status: scanRow.status,
      cached: scanRow.status === "completed",
    });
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
  if (
    scanRow.status === "draft" &&
    !forceFresh &&
    isCacheableCanonicalUrl(productRow.canonicalUrl)
  ) {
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

  const freeRetry = scanRow.status === "partial";
  const noCredits = () =>
    NextResponse.json(
      { error: "No scan credits remaining.", requiresUpgrade: true },
      { status: 402 }
    );
  if (!freeRetry && workspaceCtx.workspace.creditsRemaining <= 0) return noCredits();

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

  const attemptId = crypto.randomUUID();
  const queued = await db.transaction(async (tx) => {
    const [current] = await tx.select().from(scans).where(eq(scans.id, scanRow.id)).for("update");
    if (!current || current.status !== scanRow.status || current.attemptId !== scanRow.attemptId) {
      return "conflict";
    }
    if (current.status === "completed") {
      const [active] = await tx
        .select({ id: scans.id })
        .from(scans)
        .where(
          and(eq(scans.productId, productRow.id), inArray(scans.status, ["queued", "running"]))
        )
        .limit(1);
      if (active) return "conflict";
    }
    if (!freeRetry) {
      const [debit] = await tx
        .update(workspaces)
        .set({
          creditsRemaining: sql`${workspaces.creditsRemaining} - 1`,
        })
        .where(and(eq(workspaces.id, productRow.workspaceId), gt(workspaces.creditsRemaining, 0)))
        .returning({ id: workspaces.id });
      if (!debit) return "empty";
    }
    if (current.status === "completed") {
      const [fresh] = await tx
        .insert(scans)
        .values({ productId: productRow.id, status: "queued", attemptId })
        .returning();
      if (!fresh) throw new Error("Could not create fresh scan");
      await tx.insert(problemStatements).values(
        problems.map((p) => ({
          scanId: fresh.id,
          statement: p.statement,
          searchPhrasesJson: p.searchPhrasesJson,
          clonedFromId: p.id,
        }))
      );
      return fresh;
    }
    const [updated] = await tx
      .update(scans)
      .set({ status: "queued", attemptId })
      .where(eq(scans.id, current.id))
      .returning();
    if (!updated) throw new Error("Could not queue scan");
    return updated;
  });
  if (queued === "conflict")
    return NextResponse.json(
      { error: "Scan state changed. Refresh and try again." },
      { status: 409 }
    );
  if (queued === "empty") return noCredits();

  const data = {
    scanId: queued.id,
    productId: productRow.id,
    canonicalUrl: productRow.canonicalUrl,
    attemptId,
    freeRetry,
  };
  let sent;
  try {
    sent = await inngest.send({ id: attemptId, name: "scan/run", data });
  } catch {
    await failScanAttempt(data, true);
    return NextResponse.json({ error: "Unable to queue scan. Please try again." }, { status: 503 });
  }

  return NextResponse.json(
    {
      scanId: queued.id,
      status: "queued",
      cached: false,
      forceFresh,
      eventIds: sent.ids,
    },
    { status: 202 }
  );
}
