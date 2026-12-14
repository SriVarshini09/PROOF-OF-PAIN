import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { conversations, evidenceItems, getDb, problemStatements } from "@/db";
import { resolveActiveWorkspace } from "@/lib/auth";
import { aggregateWhatWorked } from "@/lib/tracker/conversations";

export async function GET(request: NextRequest) {
  const db = getDb();
  const ctx = await resolveActiveWorkspace(request, db);
  const ws = ctx.workspace;

  if (!ws) {
    return NextResponse.json(aggregateWhatWorked([]));
  }

  const rows = await db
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
    );

  const summary = aggregateWhatWorked(
    rows.map((r) => ({
      conversationId: r.conversationId,
      status: r.status,
      problemStatementId: r.problemStatementId,
      problemStatement: r.problemStatement ?? null,
      searchPhrases: r.searchPhrases ?? [],
      verifiedQuote: r.verifiedQuote,
    }))
  );

  return NextResponse.json(summary);
}
