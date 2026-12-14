import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import {
  FOLLOW_UP_DAYS,
  aggregateWhatWorked,
  computeFollowUpSchedule,
  computeWeeklyGoalProgress,
} from "@/lib/tracker/conversations";
import { POST as createConversationPost } from "./route";
import { PATCH as updateConversationPatch, DELETE as deleteConversationDelete } from "./[id]/route";
import { PATCH as updateDraftPatch } from "../drafts/[id]/route";
import { POST as regenerateDraftPost } from "../evidence/[id]/drafts/route";

const VALID_UUID = "22222222-2222-4222-8222-222222222222";

describe("Conversation Tracker math & what-worked aggregation", () => {
  it("automatically sets lastContactedAt and 4-day followUpDueAt when marked sent", () => {
    const now = new Date("2026-12-10T12:00:00.000Z");
    const schedule = computeFollowUpSchedule({
      nextStatus: "sent",
      previousStatus: "new",
      now,
    });

    expect(schedule.lastContactedAt?.toISOString()).toBe(now.toISOString());
    const expectedDue = new Date(now.getTime() + FOLLOW_UP_DAYS * 24 * 60 * 60 * 1000);
    expect(schedule.followUpDueAt?.toISOString()).toBe(expectedDue.toISOString());
  });

  it("clears followUpDueAt when conversation moves from sent to replied/paid", () => {
    const sentAt = new Date("2026-12-01T12:00:00.000Z");
    const dueAt = new Date("2026-12-05T12:00:00.000Z");
    const now = new Date("2026-12-03T12:00:00.000Z");

    const replied = computeFollowUpSchedule({
      nextStatus: "replied",
      previousStatus: "sent",
      existingLastContactedAt: sentAt,
      existingFollowUpDueAt: dueAt,
      now,
    });

    expect(replied.lastContactedAt?.toISOString()).toBe(sentAt.toISOString());
    expect(replied.followUpDueAt).toBeNull();
  });

  it("computes weekly 10-conversation goal progress and overdue follow-ups", () => {
    const now = new Date("2026-12-14T00:00:00.000Z");
    const progress = computeWeeklyGoalProgress(
      [
        {
          status: "sent",
          lastContactedAt: "2026-12-10T00:00:00.000Z",
          followUpDueAt: "2026-12-13T00:00:00.000Z", // overdue
        },
        {
          status: "replied",
          lastContactedAt: "2026-12-12T00:00:00.000Z",
          followUpDueAt: null,
        },
        {
          status: "new",
          lastContactedAt: null,
          followUpDueAt: null,
        },
      ],
      now
    );

    expect(progress.weeklyGoal).toBe(10);
    expect(progress.completedThisWeek).toBe(2);
    expect(progress.percentComplete).toBe(20);
    expect(progress.overdueFollowUps).toBe(1);
  });

  it("aggregates top-converting problem statements & phrases from replied/call_booked/paid only", () => {
    const summary = aggregateWhatWorked([
      {
        conversationId: "c1",
        status: "paid",
        problemStatementId: "ps-1",
        problemStatement: "Teams paying $2k+/mo for noisy observability",
        searchPhrases: ["datadog alternative", "observability bill too high"],
        verifiedQuote: "Our Datadog bill tripled",
      },
      {
        conversationId: "c2",
        status: "call_booked",
        problemStatementId: "ps-1",
        problemStatement: "Teams paying $2k+/mo for noisy observability",
        searchPhrases: ["datadog alternative", "serverless cold start tracing"],
        verifiedQuote: "Need serverless tracing",
      },
      {
        conversationId: "c3",
        status: "replied",
        problemStatementId: "ps-2",
        problemStatement: "Manual invoice reconciliation scripts",
        searchPhrases: ["stripe invoice sync workaround"],
        verifiedQuote: "Writing cron scripts for invoices",
      },
      {
        conversationId: "c4",
        status: "not_a_fit",
        problemStatementId: "ps-3",
        problemStatement: "Should be ignored",
        searchPhrases: ["ignored phrase"],
        verifiedQuote: "Ignored",
      },
    ]);

    expect(summary.totalWinningConversations).toBe(3);
    expect(summary.topProblemStatements).toHaveLength(2);
    expect(summary.topProblemStatements[0]!.problemStatementId).toBe("ps-1");
    expect(summary.topProblemStatements[0]!.conversionScore).toBe(5); // 3 (paid) + 2 (call_booked)
    expect(summary.topSearchPhrases[0]).toBe("datadog alternative");
    expect(summary.topSearchPhrases).not.toContain("ignored phrase");
    expect(summary.suggestedDescription).toContain("Teams paying $2k+/mo");
  });
});

describe("Conversation & Draft API route validation", () => {
  it("POST /api/conversations returns 400 for invalid evidenceItemId", async () => {
    const req = new NextRequest("http://localhost:3000/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ evidenceItemId: "not-a-uuid" }),
    });
    const res = await createConversationPost(req);
    expect(res.status).toBe(400);
  });

  it("PATCH & DELETE /api/conversations/[id] return 400 for invalid UUID or status", async () => {
    const badPatch = new NextRequest("http://localhost:3000/api/conversations/bad-id", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "sent" }),
    });
    const badPatchRes = await updateConversationPatch(badPatch, {
      params: Promise.resolve({ id: "bad-id" }),
    });
    expect(badPatchRes.status).toBe(400);

    const badStatus = new NextRequest(`http://localhost:3000/api/conversations/${VALID_UUID}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "invalid_stage" }),
    });
    const badStatusRes = await updateConversationPatch(badStatus, {
      params: Promise.resolve({ id: VALID_UUID }),
    });
    expect(badStatusRes.status).toBe(400);

    const badDelete = new NextRequest("http://localhost:3000/api/conversations/bad-id", {
      method: "DELETE",
    });
    const badDeleteRes = await deleteConversationDelete(badDelete, {
      params: Promise.resolve({ id: "bad-id" }),
    });
    expect(badDeleteRes.status).toBe(400);
  });

  it("PATCH /api/drafts/[id] & POST /api/evidence/[id]/drafts validate UUIDs and payloads", async () => {
    const shortBodyReq = new NextRequest(`http://localhost:3000/api/drafts/${VALID_UUID}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: "short" }),
    });
    const shortBodyRes = await updateDraftPatch(shortBodyReq, {
      params: Promise.resolve({ id: VALID_UUID }),
    });
    expect(shortBodyRes.status).toBe(400);

    const badToneReq = new NextRequest(`http://localhost:3000/api/evidence/${VALID_UUID}/drafts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tone: "aggressive_spam" }),
    });
    const badToneRes = await regenerateDraftPost(badToneReq, {
      params: Promise.resolve({ id: VALID_UUID }),
    });
    expect(badToneRes.status).toBe(400);
  });
});
