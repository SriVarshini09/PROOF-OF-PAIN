import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { and, eq, inArray } from "drizzle-orm";
import { conversations, evidenceItems, getDb, problemStatements, workspaces } from "@/db";
import { aggregateWhatWorked } from "@/lib/tracker/conversations";

const VISITOR_COOKIE_NAME = "pop_visitor_id";

function hashVisitorToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export async function GET(request: NextRequest) {
  const db = getDb();
  const visitorToken = request.cookies.get(VISITOR_COOKIE_NAME)?.value;

  if (!visitorToken) {
    return NextResponse.json(aggregateWhatWorked([]));
  }

  const hash = hashVisitorToken(visitorToken);
  const [ws] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.visitorTokenHash, hash))
    .limit(1);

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
