import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { evidenceItems, getDb, products, scans } from "@/db";
import { resolveActiveWorkspace } from "@/lib/auth";
import { getPlanEntitlements } from "@/lib/billing";
import { formatScanAsCsv, formatScanAsMarkdown } from "@/lib/export/scanExport";
import { exportFormatSchema, uuidParamSchema } from "@/lib/validation/scanSchemas";

export async function GET(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const parsedId = uuidParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Invalid scan ID" }, { status: 400 });
  }

  const formatParam = request.nextUrl.searchParams.get("format") ?? "csv";
  const parsedFormat = exportFormatSchema.safeParse(formatParam);
  if (!parsedFormat.success) {
    return NextResponse.json(
      { error: 'Invalid export format. Use "csv" or "md".' },
      { status: 400 }
    );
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
  if (!productRow || productRow.workspaceId !== workspaceCtx.workspace.id) {
    return NextResponse.json({ error: "Not authorized to export this scan" }, { status: 403 });
  }

  const evidenceRows = await db
    .select({
      id: evidenceItems.id,
      source: evidenceItems.source,
      canonicalUrl: evidenceItems.canonicalUrl,
      authorHandle: evidenceItems.authorHandle,
      authorPublicLink: evidenceItems.authorPublicLink,
      publishedAt: evidenceItems.publishedAt,
      verifiedQuote: evidenceItems.verifiedQuote,
      painScore: evidenceItems.painScore,
      budgetTier: evidenceItems.budgetTier,
      budgetQuote: evidenceItems.budgetQuote,
      intentType: evidenceItems.intentType,
      leadRank: evidenceItems.leadRank,
    })
    .from(evidenceItems)
    .where(eq(evidenceItems.scanId, scanRow.id))
    .orderBy(desc(evidenceItems.leadRank));
  const exportPayload = {
    scanId: scanRow.id,
    productName: productRow?.name ?? "Unknown Product",
    productUrl: productRow?.canonicalUrl ?? "",
    verdict: scanRow.verdict,
    isPartial: scanRow.isPartial,
    strongCount: scanRow.strongCount,
    fundedCount: scanRow.fundedCount,
    completedAt: scanRow.completedAt,
    sourceHealth: scanRow.sourceHealthJson ?? {},
    evidence: evidenceRows.slice(
      0,
      getPlanEntitlements(workspaceCtx.workspace.planTier).maxVisibleProofs ?? undefined
    ),
  };

  const shortId = scanRow.id.slice(0, 8);
  if (parsedFormat.data === "md") {
    const markdown = formatScanAsMarkdown(exportPayload);
    return new NextResponse(markdown, {
      status: 200,
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="proof-of-pain-${shortId}.md"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const csv = formatScanAsCsv(exportPayload);
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="proof-of-pain-${shortId}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
