import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { conversations, evidenceItems, getDb, problemStatements } from "@/db";
import { resolveActiveWorkspace } from "@/lib/auth";
import { buildCalibrationModel } from "@/lib/scoring/calibratedRank";
import { aggregateWhatWorked } from "@/lib/tracker/conversations";

export async function GET(request: NextRequest) {
  const db = getDb();
  const ctx = await resolveActiveWorkspace(request, db);
  const ws = ctx.workspace;

  if (!ws) {
    return NextResponse.json({
      ...aggregateWhatWorked([]),
      calibration: buildCalibrationModel([]),
    });
  }

  const [winningRows, outcomeRows] = await Promise.all([
    db
      .select({
        conversationId: conversations.id,
        status: conversations.status,
        problemStatementId: evidenceItems.problemStatementId,
        problemStatement: problemStatements.statement,
        searchPhrases: problemStatements.searchPhrasesJson,
        verifiedQuote: evidenceItems.verifiedQuote,
      })
      .from(conversations)
      .innerJoin(evidenceItems, eq(conversations.evidenceItemId, evidenceItems.id))
      .leftJoin(problemStatements, eq(evidenceItems.problemStatementId, problemStatements.id))
      .where(
        and(
          eq(conversations.workspaceId, ws.id),
          inArray(conversations.status, ["replied", "call_booked", "paid"])
        )
      ),
    db
      .select({
        source: evidenceItems.source,
        budgetTier: evidenceItems.budgetTier,
        intentType: evidenceItems.intentType,
        status: conversations.status,
      })
      .from(conversations)
      .innerJoin(evidenceItems, eq(conversations.evidenceItemId, evidenceItems.id))
      .where(eq(conversations.workspaceId, ws.id)),
  ]);

  const summary = aggregateWhatWorked(
    winningRows.map((r) => ({
      conversationId: r.conversationId,
      status: r.status,
      problemStatementId: r.problemStatementId,
      problemStatement: r.problemStatement ?? null,
      searchPhrases: r.searchPhrases ?? [],
      verifiedQuote: r.verifiedQuote,
    }))
  );

  const calibration = buildCalibrationModel(outcomeRows);

  return NextResponse.json({
    ...summary,
    calibration,
  });
}
