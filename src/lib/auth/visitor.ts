import crypto from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";

export const VISITOR_COOKIE_NAME = "pop_visitor_id";
export const VISITOR_COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

export function hashVisitorToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function readVisitorToken(request: NextRequest): string | null {
  const value = request.cookies.get(VISITOR_COOKIE_NAME)?.value?.trim();
  return value && value.length >= 8 ? value : null;
}

export function getOrCreateVisitorToken(request: NextRequest): {
  visitorToken: string;
  visitorTokenHash: string;
  isNew: boolean;
} {
  const existing = readVisitorToken(request);
  if (existing) {
    return {
      visitorToken: existing,
      visitorTokenHash: hashVisitorToken(existing),
      isNew: false,
    };
  }

  const fresh = crypto.randomUUID();
  return {
    visitorToken: fresh,
    visitorTokenHash: hashVisitorToken(fresh),
    isNew: true,
  };
}

export function attachVisitorCookie(response: NextResponse, visitorToken: string): void {
  response.cookies.set(VISITOR_COOKIE_NAME, visitorToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: VISITOR_COOKIE_MAX_AGE_SECONDS,
  });
}
