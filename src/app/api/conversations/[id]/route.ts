import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { conversations, getDb } from "@/db";
import { computeFollowUpSchedule } from "@/lib/tracker/conversations";
import { updateConversationRequestSchema, uuidParamSchema } from "@/lib/validation/scanSchemas";

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const parsedId = uuidParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  const parsed = updateConversationRequestSchema.safeParse(rawBody);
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
  const [existing] = await db
    .select()
    .from(conversations)
    .where(eq(conversations.id, parsedId.data))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }

  const nextStatus = parsed.data.status ?? existing.status;
  const explicitLastContacted =
    parsed.data.lastContactedAt !== undefined
      ? parsed.data.lastContactedAt
        ? new Date(parsed.data.lastContactedAt)
        : null
      : undefined;
  const explicitFollowUpDue =
    parsed.data.followUpDueAt !== undefined
      ? parsed.data.followUpDueAt
        ? new Date(parsed.data.followUpDueAt)
        : null
      : undefined;

  const schedule = computeFollowUpSchedule({
    nextStatus,
    previousStatus: existing.status,
    existingLastContactedAt: existing.lastContactedAt,
    existingFollowUpDueAt: existing.followUpDueAt,
    explicitLastContactedAt: explicitLastContacted,
    explicitFollowUpDueAt: explicitFollowUpDue,
  });

  const [updated] = await db
    .update(conversations)
    .set({
      status: nextStatus,
      notFitReason:
        parsed.data.notFitReason !== undefined ? parsed.data.notFitReason : existing.notFitReason,
      notes: parsed.data.notes !== undefined ? parsed.data.notes : existing.notes,
      lastContactedAt: schedule.lastContactedAt,
      followUpDueAt: schedule.followUpDueAt,
    })
    .where(eq(conversations.id, existing.id))
    .returning();

  return NextResponse.json({ conversation: updated });
}

export async function DELETE(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const parsedId = uuidParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  }

  const db = getDb();
  const deleted = await db
    .delete(conversations)
    .where(eq(conversations.id, parsedId.data))
    .returning({ id: conversations.id });

  if (deleted.length === 0) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }

  return NextResponse.json({ deleted: true, id: parsedId.data });
}
