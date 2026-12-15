import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import {
  attachSessionCookies,
  claimWorkspace,
  clearSessionCookies,
  createSupabaseServerAuthClient,
  hashVisitorToken,
  readVisitorToken,
} from "@/lib/auth";

const setSessionSchema = z.object({
  accessToken: z.string().min(10),
  refreshToken: z.string().min(5).optional(),
});

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = setSessionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json({ error: "Missing accessToken" }, { status: 400 });
  }

  const client = createSupabaseServerAuthClient();
  if (!client) {
    return NextResponse.json({ error: "Supabase Auth is not configured" }, { status: 503 });
  }

  const { data, error } = await client.auth.getUser(parsed.data.accessToken);
  if (error || !data.user) {
    return NextResponse.json({ error: "Invalid or expired session token" }, { status: 401 });
  }

  const visitorToken = readVisitorToken(request);
  const visitorTokenHash = visitorToken ? hashVisitorToken(visitorToken) : null;

  let claimResult = null;
  try {
    const db = getDb();
    claimResult = await claimWorkspace(db, {
      userId: data.user.id,
      visitorTokenHash,
    });
  } catch {
    return NextResponse.json(
      { error: "Workspace unavailable. Please retry sign-in." },
      { status: 503 }
    );
  }

  const response = NextResponse.json({
    user: { id: data.user.id, email: data.user.email ?? null },
    workspace: claimResult?.workspace ?? null,
    migrated: claimResult?.migrated ?? false,
  });

  attachSessionCookies(response, {
    accessToken: parsed.data.accessToken,
    refreshToken: parsed.data.refreshToken ?? null,
  });

  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ signedOut: true });
  clearSessionCookies(response);
  return response;
}
