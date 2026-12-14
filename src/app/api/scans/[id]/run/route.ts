import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, problemStatements, products, scans } from "@/db";
import { inngest } from "@/lib/services/inngest";
import { uuidParamSchema } from "@/lib/validation/scanSchemas";

export async function POST(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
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

  const [productRow] = await db
    .select()
    .from(products)
    .where(eq(products.id, scanRow.productId))
    .limit(1);
  if (!productRow) {
    return NextResponse.json({ error: "Product not found for scan" }, { status: 404 });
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
      eventIds: sent.ids,
    },
    { status: 202 }
  );
}
