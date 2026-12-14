import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { attachVisitorCookie, ensureActiveWorkspace } from "@/lib/auth";
import { createCheckoutSession } from "@/lib/billing";
import { getEnv } from "@/lib/env";

const checkoutRequestSchema = z.object({
  planTier: z.enum(["starter", "pro", "agency"]),
  successUrl: z.string().url().optional(),
  cancelUrl: z.string().url().optional(),
});

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request body" }, { status: 400 });
  }

  const parsed = checkoutRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid plan selection",
        issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
      { status: 400 }
    );
  }

  const env = getEnv();
  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "");

  let workspaceId = "anonymous-preview";
  let userEmail: string | null = null;
  let newVisitorToken: string | null = null;

  try {
    const db = getDb();
    const ctx = await ensureActiveWorkspace(request, db);
    workspaceId = ctx.workspace.id;
    userEmail = ctx.user?.email ?? null;
    if (ctx.isNewVisitor && ctx.visitorToken) {
      newVisitorToken = ctx.visitorToken;
    }
  } catch {
    // Allow compile-safe stub checkout even when DATABASE_URL is absent in local preview
  }

  try {
    const session = await createCheckoutSession({
      planTier: parsed.data.planTier,
      workspaceId,
      userEmail,
      successUrl:
        parsed.data.successUrl ?? `${appUrl}/app/history?upgraded=${parsed.data.planTier}`,
      cancelUrl: parsed.data.cancelUrl ?? `${appUrl}/pricing`,
    });

    const response = NextResponse.json(session, { status: 200 });
    if (newVisitorToken) {
      attachVisitorCookie(response, newVisitorToken);
    }
    return response;
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unable to create checkout session";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
