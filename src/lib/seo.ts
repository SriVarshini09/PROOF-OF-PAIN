import { getEnv } from "@/lib/env";

const FALLBACK_APP_URL = "https://proofofpain.app";

export function getAppBaseUrl(): URL {
  try {
    const raw = getEnv().NEXT_PUBLIC_APP_URL;
    const parsed = new URL(raw);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed;
    }
  } catch {
    // Fall back to canonical production URL
  }
  return new URL(FALLBACK_APP_URL);
}

export function getAppOrigin(): string {
  return getAppBaseUrl().origin;
}
