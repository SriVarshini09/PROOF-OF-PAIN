import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { resolveActiveWorkspace } from "@/lib/auth";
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

  try {
    const { user, workspace } = await resolveActiveWorkspace(request, getDb());
    if (!user || !workspace || workspace.ownerUserId !== user.id) {
      return NextResponse.json(
        { error: "Sign in to your workspace before checkout." },
        { status: 401 }
      );
    }
    if (parsed.data.planTier !== "starter" && ["agency", "pro"].includes(workspace.planTier)) {
      return NextResponse.json(
        { error: "Manage your existing subscription with your billing provider." },
        { status: 409 }
      );
    }
    const session = await createCheckoutSession({
      planTier: parsed.data.planTier,
      workspaceId: workspace.id,
      userEmail: user.email,
      successUrl:
        parsed.data.successUrl ?? `${appOrigin}/app/history?upgraded=${parsed.data.planTier}`,
      cancelUrl: parsed.data.cancelUrl ?? `${appOrigin}/pricing`,
    });

    return NextResponse.json(session);
  } catch {
    return NextResponse.json(
      { error: "Unable to create checkout session. Please try again." },
      { status: 502 }
    );
  }
}
