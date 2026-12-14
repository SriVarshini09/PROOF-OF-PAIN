import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import {
  claimAnonymousWorkspace,
  getAuthenticatedUser,
  hashVisitorToken,
  readVisitorToken,
} from "@/lib/auth";

const claimRequestSchema = z
  .object({
    visitorToken: z.string().trim().min(8).max(200).optional(),
  })
  .optional();

export async function POST(request: NextRequest) {
  const user = await getAuthenticatedUser(request);
  if (!user) {
    return NextResponse.json(
      { error: "Authentication required to claim a workspace" },
      { status: 401 }
    );
  }

  let bodyToken: string | undefined;
  try {
    const raw = await request.json();
    const parsed = claimRequestSchema.safeParse(raw);
    if (parsed.success) {
      bodyToken = parsed.data?.visitorToken;
    }
  } catch {
    // Empty body is valid; cookie token will be used
  }

  const visitorToken = bodyToken ?? readVisitorToken(request);
  const visitorTokenHash = visitorToken ? hashVisitorToken(visitorToken) : null;

  const db = getDb();
  const result = await claimAnonymousWorkspace(db, {
    userId: user.id,
    visitorTokenHash,
  });

  return NextResponse.json({
    workspace: result.workspace,
    migrated: result.migrated,
    movedProductsCount: result.movedProductsCount,
    movedConversationsCount: result.movedConversationsCount,
  });
}
