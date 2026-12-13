import { getEnv } from "@/lib/env";

export interface TurnstileVerificationResult {
  success: boolean;
  bypassed: boolean;
  errorCodes: string[];
}

const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export async function verifyTurnstileToken(
  token: string | null | undefined,
  remoteIp?: string
): Promise<TurnstileVerificationResult> {
  const env = getEnv();

  if (!env.TURNSTILE_SECRET_KEY) {
    if (env.NODE_ENV === "production") {
      return {
        success: false,
        bypassed: false,
        errorCodes: ["turnstile-secret-not-configured"],
      };
    }

    return {
      success: true,
      bypassed: true,
      errorCodes: [],
    };
  }

  if (!token || token.trim().length === 0) {
    return {
      success: false,
      bypassed: false,
      errorCodes: ["missing-input-response"],
    };
  }

  const formData = new URLSearchParams();
  formData.set("secret", env.TURNSTILE_SECRET_KEY);
  formData.set("response", token);
  if (remoteIp) {
    formData.set("remoteip", remoteIp);
  }

  const response = await fetch(TURNSTILE_VERIFY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: formData.toString(),
  });

  if (!response.ok) {
    return {
      success: false,
      bypassed: false,
      errorCodes: [`http-${response.status}`],
    };
  }

  const payload = (await response.json()) as {
    success?: boolean;
    "error-codes"?: string[];
  };

  return {
    success: Boolean(payload.success),
    bypassed: false,
    errorCodes: payload["error-codes"] ?? [],
  };
}
