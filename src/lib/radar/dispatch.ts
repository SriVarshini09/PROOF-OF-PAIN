import { getEnv, type AppEnv } from "@/lib/env";
import { buildSlackBlockKitPayload, renderRadarEmailHtml, type RadarDigest } from "./digest";
import { validateSlackWebhookUrl } from "./schedule";

export interface EmailDispatchResult {
  sent: boolean;
  skipped: boolean;
  messageId?: string;
  error?: string;
}

export interface SlackDispatchResult {
  sent: boolean;
  skipped: boolean;
  status?: number;
  error?: string;
}

export interface RadarDispatchOptions {
  env?: Partial<AppEnv>;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

export async function sendRadarEmailViaResend(
  params: { to: string; digest: RadarDigest; idempotencyKey?: string },
  options?: RadarDispatchOptions
): Promise<EmailDispatchResult> {
  const env = options?.env ? { ...getEnv(), ...options.env } : getEnv();
  if (!env.RESEND_API_KEY) {
    return {
      sent: false,
      skipped: true,
      error: "RESEND_API_KEY is not configured",
    };
  }

  const from = env.RESEND_FROM_EMAIL ?? "Proof of Pain Radar <radar@proofofpain.com>";
  const rendered = renderRadarEmailHtml(params.digest, env.NEXT_PUBLIC_APP_URL);
  const fetchImpl = options?.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options?.timeoutMs ?? 10_000);

  try {
    const res = await fetchImpl("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        ...(params.idempotencyKey && { "Idempotency-Key": params.idempotencyKey }),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return {
        sent: false,
        skipped: false,
        error: `Resend returned HTTP ${res.status}: ${errText.slice(0, 180)}`,
      };
    }

    const data = (await res.json().catch(() => ({}))) as { id?: string };
    return {
      sent: true,
      skipped: false,
      messageId: data.id,
    };
  } catch (err) {
    return {
      sent: false,
      skipped: false,
      error: err instanceof Error ? err.message : "Failed to send Resend email",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function sendRadarSlackWebhook(
  webhookUrl: string,
  digest: RadarDigest,
  options?: RadarDispatchOptions
): Promise<SlackDispatchResult> {
  const validation = validateSlackWebhookUrl(webhookUrl);
  if (!validation.valid || !validation.normalizedUrl) {
    return {
      sent: false,
      skipped: true,
      error: validation.reason ?? "Invalid Slack webhook URL",
    };
  }

  const env = options?.env ? { ...getEnv(), ...options.env } : getEnv();
  const payload = buildSlackBlockKitPayload(digest, env.NEXT_PUBLIC_APP_URL);
  const fetchImpl = options?.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options?.timeoutMs ?? 10_000);

  try {
    const res = await fetchImpl(validation.normalizedUrl, {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      return {
        sent: false,
        skipped: false,
        status: res.status,
        error: `Slack webhook returned HTTP ${res.status}: ${errText.slice(0, 160)}`,
      };
    }

    return {
      sent: true,
      skipped: false,
      status: res.status,
    };
  } catch (err) {
    return {
      sent: false,
      skipped: false,
      error: err instanceof Error ? err.message : "Failed to post Slack webhook",
    };
  } finally {
    clearTimeout(timer);
  }
}
