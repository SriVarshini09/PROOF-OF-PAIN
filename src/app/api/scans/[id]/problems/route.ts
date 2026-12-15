import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, problemStatements, products, scans, type InferredIcp } from "@/db";
import { resolveActiveWorkspace } from "@/lib/auth";
import { updateProblemsRequestSchema, uuidParamSchema } from "@/lib/validation/scanSchemas";

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const parsedId = uuidParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Invalid scan ID" }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  const parsed = updateProblemsRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Validation failed",
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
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

  if (!productRow) {
    return NextResponse.json({ error: "Product not found for scan" }, { status: 404 });
  }
  if (productRow.workspaceId !== workspaceCtx.workspace.id) {
    return NextResponse.json({ error: "Not authorized to modify this scan" }, { status: 403 });
  }

  let updatedIcp: InferredIcp | null = productRow.inferredIcpJson;
  if (parsed.data.icp || parsed.data.tone) {
    const baseIcp: InferredIcp = parsed.data.icp ??
      productRow.inferredIcpJson ?? {
        targetRole: "",
        companySize: "",
        category: "",
        coreValueProp: "",
        painHypotheses: [],
      };

    updatedIcp = {
      ...baseIcp,
      ...(parsed.data.tone ? { outreachTone: parsed.data.tone } : {}),
    };

    await db
      .update(products)
      .set({ inferredIcpJson: updatedIcp })
      .where(eq(products.id, productRow.id));
  }

  await db.delete(problemStatements).where(eq(problemStatements.scanId, scanRow.id));

  const insertedProblems = await db
    .insert(problemStatements)
    .values(
      parsed.data.problems.map((problem) => ({
        scanId: scanRow.id,
        statement: problem.statement,
        searchPhrasesJson: problem.searchPhrases,
      }))
    )
    .returning();

  return NextResponse.json({
    scanId: scanRow.id,
    icp: updatedIcp,
    problemStatements: insertedProblems,
  });
}
