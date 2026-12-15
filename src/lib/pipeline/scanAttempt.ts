import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb, products, scans, workspaces } from "@/db";

export async function failScanAttempt(
  attempt: { scanId: string; attemptId?: string; freeRetry?: boolean },
  dispatchOnly = false
) {
  const { scanId, attemptId, freeRetry } = attempt;
  if (!attemptId) return;
  return getDb().transaction(async (tx) => {
    const [failed] = await tx
      .update(scans)
      .set({
        attemptId: null,
        status: freeRetry ? "partial" : dispatchOnly ? "draft" : "failed",
        isPartial: Boolean(freeRetry),
      })
      .where(
        and(
          eq(scans.id, scanId),
          eq(scans.attemptId, attemptId),
          inArray(scans.status, dispatchOnly ? ["queued"] : ["queued", "running"])
        )
      )
      .returning({ productId: scans.productId });
    if (!failed || freeRetry) return;
    const owner = tx
      .select({ id: products.workspaceId })
      .from(products)
      .where(eq(products.id, failed.productId));
    await tx
      .update(workspaces)
      .set({ creditsRemaining: sql`${workspaces.creditsRemaining} + 1` })
      .where(inArray(workspaces.id, owner));
  });
}
