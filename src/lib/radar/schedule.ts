export type RadarCadence = "weekly" | "daily";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

const ALLOWED_SLACK_WEBHOOK_HOSTS = new Set(["hooks.slack.com", "hooks.slack-gov.com"]);

export function computeNextRunAt(cadence: RadarCadence, from: Date = new Date()): Date {
  const days = cadence === "daily" ? 1 : 7;
  return new Date(from.getTime() + days * MS_PER_DAY);
}

export interface SlackWebhookValidationResult {
  valid: boolean;
  normalizedUrl?: string;
  reason?: string;
}

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    lower === "localhost" ||
    lower === "::1" ||
    lower === "0.0.0.0" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal")
  ) {
    return true;
  }

  // IPv4 private/loopback/link-local ranges
  const ipv4 = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Strictly validates a Slack incoming webhook URL with SSRF protection:
 * - HTTPS only
 * - No credentials in URL
 * - Rejects loopback/private IPs
 * - Allowlists official Slack incoming webhook hosts and /services/ path
 */
export function validateSlackWebhookUrl(rawUrl: string): SlackWebhookValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, reason: "Slack webhook URL cannot be empty" };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: "Malformed Slack webhook URL" };
  }

  if (parsed.protocol !== "https:") {
    return { valid: false, reason: "Slack webhook URL must use HTTPS" };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, reason: "Slack webhook URL must not contain credentials" };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (isPrivateOrLoopbackHost(hostname)) {
    return { valid: false, reason: "Private or loopback hosts are blocked" };
  }

  if (!ALLOWED_SLACK_WEBHOOK_HOSTS.has(hostname) || parsed.port || parsed.search) {
    return {
      valid: false,
      reason: "Slack webhook URL must point to hooks.slack.com or hooks.slack-gov.com",
    };
  }

  if (!/^\/services\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(parsed.pathname)) {
    return {
      valid: false,
      reason: "Slack webhook URL must match https://hooks.slack.com/services/T.../B.../...",
    };
  }

  parsed.hash = "";
  return { valid: true, normalizedUrl: parsed.toString() };
}

export function publicRadarSchedule<T extends { slackWebhookUrl: string | null }>(schedule: T) {
  return { ...schedule, slackWebhookUrl: schedule.slackWebhookUrl ? "configured" : null };
}

export function radarChannelError(
  emailEnabled: boolean,
  slackWebhookUrl: string | null,
  ownerUserId: string | null
) {
  if (!emailEnabled && !slackWebhookUrl) return "Enable email or add a Slack webhook.";
  if (emailEnabled && !ownerUserId) return "Sign in to receive Radar emails.";
  return null;
}
