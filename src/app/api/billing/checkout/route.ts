import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { attachVisitorCookie, ensureActiveWorkspace } from "@/lib/auth";
import { createCheckoutSession } from "@/lib/billing";
import { getAppOrigin } from "@/lib/seo";

const checkoutRequestSchema = z.object({
  planTier: z.enum(["starter", "pro", "agency"]),
  successUrl: z.string().url().optional(),
  cancelUrl: z.string().url().optional(),
});

function isSameOriginRedirectUrl(rawUrl: string, allowedOrigin: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    return parsed.origin === allowedOrigin;
  } catch {
    return false;
  }
}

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

  const appOrigin = getAppOrigin();

  if (parsed.data.successUrl && !isSameOriginRedirectUrl(parsed.data.successUrl, appOrigin)) {
    return NextResponse.json(
      { error: "successUrl must match the application origin" },
      { status: 400 }
    );
  }

  if (parsed.data.cancelUrl && !isSameOriginRedirectUrl(parsed.data.cancelUrl, appOrigin)) {
    return NextResponse.json(
      { error: "cancelUrl must match the application origin" },
      { status: 400 }
    );
  }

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
        parsed.data.successUrl ?? `${appOrigin}/app/history?upgraded=${parsed.data.planTier}`,
      cancelUrl: parsed.data.cancelUrl ?? `${appOrigin}/pricing`,
    });

    const response = NextResponse.json(session, { status: 200 });
    if (newVisitorToken) {
      attachVisitorCookie(response, newVisitorToken);
    }
    return response;
  } catch {
    return NextResponse.json(
      { error: "Unable to create checkout session. Please try again." },
      { status: 502 }
    );
  }
}
