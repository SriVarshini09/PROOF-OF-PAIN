import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/db";
import {
  attachSessionCookies,
  claimWorkspace,
  createSupabaseServerAuthClient,
  hashVisitorToken,
  readVisitorToken,
} from "@/lib/auth";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const nextParam = searchParams.get("next") ?? "/app/history";
  let safeNext = "/app/history";
  if (nextParam.startsWith("/") && !nextParam.startsWith("//") && !nextParam.startsWith("/\\")) {
    try {
      const resolved = new URL(nextParam, origin);
      if (resolved.origin === origin) {
        safeNext = `${resolved.pathname}${resolved.search}${resolved.hash}`;
      }
    } catch {
      safeNext = "/app/history";
    }
  }

  if (!code) {
    return NextResponse.redirect(new URL(`/auth/login?error=missing_code`, origin));
  }

  const client = createSupabaseServerAuthClient(request);
  if (!client) {
    return NextResponse.redirect(new URL(`/auth/login?error=auth_unconfigured`, origin));
  }

  const { data, error } = await client.auth.exchangeCodeForSession(code);
  if (error || !data.session || !data.user) {
    return NextResponse.redirect(
      new URL(`/auth/login?error=${encodeURIComponent(error?.message ?? "auth_failed")}`, origin)
    );
  }

  const visitorToken = readVisitorToken(request);
  const visitorTokenHash = visitorToken ? hashVisitorToken(visitorToken) : null;

  try {
    const db = getDb();
    await claimWorkspace(db, {
      userId: data.user.id,
      visitorTokenHash,
    });
  } catch {
    return NextResponse.redirect(new URL("/auth/login?error=workspace_unavailable", origin));
  }

  const response = NextResponse.redirect(new URL(safeNext, origin));
  for (const cookie of request.cookies.getAll()) {
    if (cookie.name.startsWith("pop-login-") && cookie.name.endsWith("-code-verifier"))
      response.cookies.delete(cookie.name);
  }
  attachSessionCookies(response, {
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
    expiresIn: data.session.expires_in,
  });

  return response;
}
