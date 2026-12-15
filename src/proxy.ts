import { NextRequest, NextResponse } from "next/server";
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  createSupabaseServerAuthClient,
  attachSessionCookies,
  clearSessionCookies,
} from "@/lib/auth/supabase";

export async function proxy(request: NextRequest) {
  const refreshToken = request.cookies.get(REFRESH_TOKEN_COOKIE)?.value;
  if (
    !refreshToken ||
    request.cookies.has(ACCESS_TOKEN_COOKIE) ||
    request.headers.has("authorization")
  )
    return NextResponse.next();
  const client = createSupabaseServerAuthClient();
  if (!client) return NextResponse.next();
  const { data, error } = await client.auth.refreshSession({ refresh_token: refreshToken });
  if (!data.session) {
    if (!error?.status || error.status >= 500 || error.status === 429)
      return NextResponse.json({ error: "Sign-in temporarily unavailable." }, { status: 503 });
    const response = NextResponse.next();
    clearSessionCookies(response);
    return response;
  }
  request.cookies.set(ACCESS_TOKEN_COOKIE, data.session.access_token);
  const response = NextResponse.next({ request: { headers: request.headers } });
  attachSessionCookies(response, {
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
    expiresIn: data.session.expires_in,
  });
  return response;
}

export const config = {
  matcher: ["/dossier/:path*", "/api/((?!auth/|webhooks/|inngest|health|og/).*)"],
};
