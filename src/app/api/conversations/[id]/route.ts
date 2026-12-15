import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { conversations, getDb } from "@/db";
import { resolveActiveWorkspace } from "@/lib/auth";
import { scrubPii } from "@/lib/compliance/piiScrubber";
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
  const workspaceCtx = await resolveActiveWorkspace(request, db);
  if (!workspaceCtx.workspace) {
    return NextResponse.json({ error: "Workspace session required" }, { status: 401 });
  }

  const [existing] = await db
    .select()
    .from(conversations)
    .where(eq(conversations.id, parsedId.data))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }

  if (existing.workspaceId !== workspaceCtx.workspace.id) {
    return NextResponse.json(
      { error: "Not authorized to update this conversation" },
      { status: 403 }
    );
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

  const nextNotes =
    parsed.data.notes !== undefined
      ? parsed.data.notes
        ? scrubPii(parsed.data.notes).cleanText
        : null
      : existing.notes;

  const nextNotFitReason =
    parsed.data.notFitReason !== undefined
      ? parsed.data.notFitReason
        ? scrubPii(parsed.data.notFitReason).cleanText
        : null
      : existing.notFitReason;

  const [updated] = await db
    .update(conversations)
    .set({
      status: nextStatus,
      notFitReason: nextNotFitReason,
      notes: nextNotes,
      lastContactedAt: schedule.lastContactedAt,
      followUpDueAt: schedule.followUpDueAt,
    })
    .where(eq(conversations.id, existing.id))
    .returning();

  return NextResponse.json({ conversation: updated });
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const parsedId = uuidParamSchema.safeParse(id);
  if (!parsedId.success) {
    return NextResponse.json({ error: "Invalid conversation ID" }, { status: 400 });
  }

  const db = getDb();
  const workspaceCtx = await resolveActiveWorkspace(request, db);
  if (!workspaceCtx.workspace) {
    return NextResponse.json({ error: "Workspace session required" }, { status: 401 });
  }

  const [existing] = await db
    .select({ id: conversations.id, workspaceId: conversations.workspaceId })
    .from(conversations)
    .where(eq(conversations.id, parsedId.data))
    .limit(1);

  if (!existing) {
    return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
  }

  if (existing.workspaceId !== workspaceCtx.workspace.id) {
    return NextResponse.json(
      { error: "Not authorized to delete this conversation" },
      { status: 403 }
    );
  }

  await db.delete(conversations).where(eq(conversations.id, existing.id));

  return NextResponse.json({ deleted: true, id: existing.id });
}
