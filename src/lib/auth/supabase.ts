import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { NextRequest, NextResponse } from "next/server";
import { getEnv } from "@/lib/env";
import { VISITOR_COOKIE_NAME } from "./visitor";

export const ACCESS_TOKEN_COOKIE = "pop_sb_access_token";
export const REFRESH_TOKEN_COOKIE = "pop_sb_refresh_token";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 14;

export interface AuthenticatedUser {
  id: string;
  email: string | null;
}

export function isSupabaseAuthConfigured(): boolean {
  const env = getEnv();
  return Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export function createSupabaseServerAuthClient(request?: NextRequest): SupabaseClient | null {
  const env = getEnv();
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
    return null;
  }

  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    auth: {
      flowType: "pkce",
      storageKey: "pop-login",
      persistSession: Boolean(request),
      storage: request
        ? {
            getItem: (key) =>
              key.endsWith("-code-verifier") ? (request.cookies.get(key)?.value ?? null) : null,
            setItem: () => {},
            removeItem: () => {},
          }
        : undefined,
      autoRefreshToken: false,
    },
  });
}

export function readAccessTokenFromRequest(request: NextRequest): string | null {
  const authHeader = request.headers.get("authorization");
  if (authHeader && /^Bearer\s+/i.test(authHeader)) {
    const token = authHeader.replace(/^Bearer\s+/i, "").trim();
    if (token) return token;
  }

  const cookieToken = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value?.trim();
  return cookieToken || null;
}

export async function getAuthenticatedUser(
  request: NextRequest
): Promise<AuthenticatedUser | null> {
  const token = readAccessTokenFromRequest(request);
  if (!token) {
    return null;
  }

  const client = createSupabaseServerAuthClient();
  if (!client) {
    return null;
  }

  try {
    const { data, error } = await client.auth.getUser(token);
    if (error || !data.user) {
      return null;
    }

    return {
      id: data.user.id,
      email: data.user.email ?? null,
    };
  } catch {
    return null;
  }
}

export function attachSessionCookies(
  response: NextResponse,
  tokens: { accessToken: string; refreshToken?: string | null; expiresIn?: number }
): void {
  const cookieBase = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
  };

  response.cookies.set(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
    ...cookieBase,
    maxAge: tokens.expiresIn ? Math.max(1, tokens.expiresIn - 30) : SESSION_MAX_AGE_SECONDS,
  });
  response.cookies.delete(VISITOR_COOKIE_NAME);
  if (tokens.refreshToken) {
    response.cookies.set(REFRESH_TOKEN_COOKIE, tokens.refreshToken, cookieBase);
  } else {
    response.cookies.delete(REFRESH_TOKEN_COOKIE);
  }
}

export function clearSessionCookies(response: NextResponse): void {
  response.cookies.set(ACCESS_TOKEN_COOKIE, "", { path: "/", maxAge: 0 });
  response.cookies.set(REFRESH_TOKEN_COOKIE, "", { path: "/", maxAge: 0 });
}
