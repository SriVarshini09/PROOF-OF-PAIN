import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { conversations, evidenceItems, getDb, problemStatements, products, scans } from "@/db";
import { resolveActiveWorkspace } from "@/lib/auth";
import { scrubPii } from "@/lib/compliance/piiScrubber";
import { computeFollowUpSchedule, computeWeeklyGoalProgress } from "@/lib/tracker/conversations";
import { createConversationRequestSchema } from "@/lib/validation/scanSchemas";

export async function GET(request: NextRequest) {
  const db = getDb();
  const ctx = await resolveActiveWorkspace(request, db);
  const workspaceId = ctx.workspace?.id ?? null;

  if (!workspaceId) {
    return NextResponse.json({
      conversations: [],
      weeklyProgress: computeWeeklyGoalProgress([]),
    });
  }

  const rows = await db
    .select({
      id: conversations.id,
      workspaceId: conversations.workspaceId,
      evidenceItemId: conversations.evidenceItemId,
      status: conversations.status,
      notFitReason: conversations.notFitReason,
      notes: conversations.notes,
      lastContactedAt: conversations.lastContactedAt,
      followUpDueAt: conversations.followUpDueAt,
      evidence: {
        id: evidenceItems.id,
        scanId: evidenceItems.scanId,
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
      },
      problemStatement: problemStatements.statement,
    })
    .from(conversations)
    .innerJoin(evidenceItems, eq(conversations.evidenceItemId, evidenceItems.id))
    .leftJoin(problemStatements, eq(evidenceItems.problemStatementId, problemStatements.id))
    .where(eq(conversations.workspaceId, workspaceId))
    .orderBy(desc(evidenceItems.leadRank));

  const weeklyProgress = computeWeeklyGoalProgress(rows);

  return NextResponse.json({
    conversations: rows,
    weeklyProgress,
  });
}

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  const parsed = createConversationRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Validation failed",
        issues: parsed.error.issues.map((i) => ({
          path: i.path.join("."),
          message: i.message,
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

  const [evidenceRow] = await db
    .select()
    .from(evidenceItems)
    .where(eq(evidenceItems.id, parsed.data.evidenceItemId))
    .limit(1);

  if (!evidenceRow) {
    return NextResponse.json({ error: "Evidence item not found" }, { status: 404 });
  }

  const [scanRow] = await db.select().from(scans).where(eq(scans.id, evidenceRow.scanId)).limit(1);

  const [productRow] = scanRow
    ? await db.select().from(products).where(eq(products.id, scanRow.productId)).limit(1)
    : [];

  if (!productRow) {
    return NextResponse.json({ error: "Workspace not found for evidence item" }, { status: 404 });
  }

  if (productRow.workspaceId !== workspaceCtx.workspace.id) {
    return NextResponse.json(
      { error: "Not authorized to track conversations for this evidence item" },
      { status: 403 }
    );
  }

  const cleanNotes = parsed.data.notes ? scrubPii(parsed.data.notes).cleanText : null;
  const cleanNotFitReason = parsed.data.notFitReason
    ? scrubPii(parsed.data.notFitReason).cleanText
    : null;

  const schedule = computeFollowUpSchedule({
    nextStatus: parsed.data.status,
    previousStatus: null,
  });

  const [saved] = await db
    .insert(conversations)
    .values({
      workspaceId: workspaceCtx.workspace.id,
      evidenceItemId: evidenceRow.id,
      status: parsed.data.status,
      notes: cleanNotes,
      notFitReason: cleanNotFitReason,
      lastContactedAt: schedule.lastContactedAt,
      followUpDueAt: schedule.followUpDueAt,
    })
    .onConflictDoUpdate({
      target: [conversations.workspaceId, conversations.evidenceItemId],
      set: {
        status: parsed.data.status,
        notes: cleanNotes,
        notFitReason: cleanNotFitReason,
        lastContactedAt: schedule.lastContactedAt,
        followUpDueAt: schedule.followUpDueAt,
      },
    })
    .returning();

  return NextResponse.json({ conversation: saved }, { status: 201 });
}
