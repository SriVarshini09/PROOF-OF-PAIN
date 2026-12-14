import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import {
  conversations,
  evidenceItems,
  getDb,
  problemStatements,
  products,
  scans,
  workspaces,
} from "@/db";
import { computeFollowUpSchedule, computeWeeklyGoalProgress } from "@/lib/tracker/conversations";
import { createConversationRequestSchema } from "@/lib/validation/scanSchemas";

const VISITOR_COOKIE_NAME = "pop_visitor_id";

function hashVisitorToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function GET(request: NextRequest) {
  const db = getDb();
  const visitorToken = request.cookies.get(VISITOR_COOKIE_NAME)?.value;

  let workspaceId: string | null = null;
  if (visitorToken) {
    const hash = hashVisitorToken(visitorToken);
    const [ws] = await db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.visitorTokenHash, hash))
      .limit(1);
    workspaceId = ws?.id ?? null;
  }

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

  const schedule = computeFollowUpSchedule({
    nextStatus: parsed.data.status,
    previousStatus: null,
  });

  const [saved] = await db
    .insert(conversations)
    .values({
      workspaceId: productRow.workspaceId,
      evidenceItemId: evidenceRow.id,
      status: parsed.data.status,
      notes: parsed.data.notes ?? null,
      notFitReason: parsed.data.notFitReason ?? null,
      lastContactedAt: schedule.lastContactedAt,
      followUpDueAt: schedule.followUpDueAt,
    })
    .onConflictDoUpdate({
      target: [conversations.workspaceId, conversations.evidenceItemId],
      set: {
        status: parsed.data.status,
        notes: parsed.data.notes ?? null,
        notFitReason: parsed.data.notFitReason ?? null,
        lastContactedAt: schedule.lastContactedAt,
        followUpDueAt: schedule.followUpDueAt,
      },
    })
    .returning();

  return NextResponse.json({ conversation: saved }, { status: 201 });
}
