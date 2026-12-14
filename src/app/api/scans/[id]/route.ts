import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { competitors, evidenceItems, getDb, problemStatements, products, scans } from "@/db";
import { computeBudgetProofMatrix } from "@/lib/scoring/matrix";
import { uuidParamSchema } from "@/lib/validation/scanSchemas";

export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const parsedId = uuidParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Invalid scan ID" }, { status: 400 });
  }

  const db = getDb();
  const [scanRow] = await db.select().from(scans).where(eq(scans.id, parsedId.data)).limit(1);
  if (!scanRow) {
    return NextResponse.json({ error: "Scan not found" }, { status: 404 });
  }

  const [productRows, problemRows, evidenceRows] = await Promise.all([
    db.select().from(products).where(eq(products.id, scanRow.productId)).limit(1),
    db.select().from(problemStatements).where(eq(problemStatements.scanId, scanRow.id)),
    db
      .select({
        id: evidenceItems.id,
        scanId: evidenceItems.scanId,
        problemStatementId: evidenceItems.problemStatementId,
        source: evidenceItems.source,
        canonicalUrl: evidenceItems.canonicalUrl,
        authorHandle: evidenceItems.authorHandle,
        authorPublicLink: evidenceItems.authorPublicLink,
        publishedAt: evidenceItems.publishedAt,
        excerptClean: evidenceItems.excerptClean,
        verifiedQuote: evidenceItems.verifiedQuote,
        painScore: evidenceItems.painScore,
        budgetTier: evidenceItems.budgetTier,
        budgetQuote: evidenceItems.budgetQuote,
        intentType: evidenceItems.intentType,
        leadRank: evidenceItems.leadRank,
      })
      .from(evidenceItems)
      .where(eq(evidenceItems.scanId, scanRow.id))
      .orderBy(desc(evidenceItems.leadRank)),
  ]);

  const productRow = productRows[0] ?? null;
  const competitorRows = productRow
    ? await db.select().from(competitors).where(eq(competitors.productId, productRow.id))
    : [];

  const matrix = computeBudgetProofMatrix(evidenceRows);

  return NextResponse.json({
    scan: scanRow,
    product: productRow,
    competitors: competitorRows,
    problemStatements: problemRows,
    evidence: evidenceRows,
    matrix,
  });
}
