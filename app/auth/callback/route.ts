import { NextResponse, type NextRequest } from "next/server";
import {
  createServerSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/db/server";

function getSafeNextPath(nextParam: string | null, origin: string): string {
  if (
    !nextParam ||
    !nextParam.startsWith("/") ||
    nextParam.startsWith("//") ||
    nextParam.includes("\\")
  ) {
    return "/app";
  }

  try {
    const resolved = new URL(nextParam, origin);
    if (resolved.origin !== origin) {
      return "/app";
    }
    return `${resolved.pathname}${resolved.search}`;
  } catch {
    return "/app";
  }
}

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const safeNext = getSafeNextPath(searchParams.get("next"), origin);

  if (!isSupabaseConfigured()) {
    return NextResponse.redirect(`${origin}/login?error=unconfigured`);
  }

  if (code) {
    const supabase = await createServerSupabaseClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${safeNext}`);
    }
  }

  return NextResponse.redirect(`${origin}/login?error=auth_callback`);
}
