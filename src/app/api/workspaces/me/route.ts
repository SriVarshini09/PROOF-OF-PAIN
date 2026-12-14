import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb, products, scans } from "@/db";
import { resolveActiveWorkspace } from "@/lib/auth";
import { getPlanDefinition } from "@/lib/billing";

export async function GET(request: NextRequest) {
  const db = getDb();
  const ctx = await resolveActiveWorkspace(request, db);

  if (!ctx.workspace) {
    const freePlan = getPlanDefinition("free");
    return NextResponse.json({
      user: ctx.user,
      workspace: null,
      plan: freePlan,
      scans: [],
    });
  }

  const historyRows = await db
    .select({
      scanId: scans.id,
      status: scans.status,
      verdict: scans.verdict,
      isPartial: scans.isPartial,
      strongCount: scans.strongCount,
      fundedCount: scans.fundedCount,
      completedAt: scans.completedAt,
      createdAt: scans.createdAt,
      productId: products.id,
      productName: products.name,
      canonicalUrl: products.canonicalUrl,
    })
    .from(scans)
    .innerJoin(products, eq(scans.productId, products.id))
    .where(eq(products.workspaceId, ctx.workspace.id))
    .orderBy(desc(scans.createdAt))
    .limit(50);

  return NextResponse.json({
    user: ctx.user,
    workspace: ctx.workspace,
    plan: getPlanDefinition(ctx.workspace.planTier),
    scans: historyRows,
  });
}
