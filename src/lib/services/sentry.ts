import * as Sentry from "@sentry/nextjs";
import { getEnv } from "@/lib/env";

let initialized = false;

export function getSentryConfig() {
  const env = getEnv();
  const dsn = env.SENTRY_DSN ?? env.NEXT_PUBLIC_SENTRY_DSN;

  return {
    dsn,
    enabled: Boolean(dsn),
    environment: env.NODE_ENV,
    tracesSampleRate: env.NODE_ENV === "production" ? 0.1 : 1.0,
  };
}

export function initSentryIfConfigured(): boolean {
  if (initialized) {
    return true;
  }

  const config = getSentryConfig();
  if (!config.enabled || !config.dsn) {
    return false;
  }

  Sentry.init({
    dsn: config.dsn,
    environment: config.environment,
    tracesSampleRate: config.tracesSampleRate,
  });

  initialized = true;
  return true;
}

export function captureServiceException(error: unknown, context?: Record<string, unknown>): void {
  if (!initSentryIfConfigured()) {
    return;
  }

  Sentry.captureException(error, context ? { extra: context } : undefined);
}
