import { z } from "zod";

const optionalString = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().min(1).optional()
);

const optionalUrl = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().url().optional()
);

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: optionalUrl.default("http://localhost:3000"),

  // Supabase
  NEXT_PUBLIC_SUPABASE_URL: optionalUrl,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: optionalString,
  SUPABASE_SERVICE_ROLE_KEY: optionalString,
  DATABASE_URL: optionalString,

  // Upstash Redis
  UPSTASH_REDIS_REST_URL: optionalUrl,
  UPSTASH_REDIS_REST_TOKEN: optionalString,

  // Inngest
  INNGEST_EVENT_KEY: optionalString,
  INNGEST_SIGNING_KEY: optionalString,

  // Cloudflare Turnstile
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: optionalString,
  TURNSTILE_SECRET_KEY: optionalString,

  // Sentry
  NEXT_PUBLIC_SENTRY_DSN: optionalUrl,
  SENTRY_DSN: optionalUrl,
  SENTRY_AUTH_TOKEN: optionalString,
  SENTRY_ORG: optionalString,
  SENTRY_PROJECT: optionalString,

  // PostHog
  NEXT_PUBLIC_POSTHOG_KEY: optionalString,
  NEXT_PUBLIC_POSTHOG_HOST: optionalUrl.default("https://us.i.posthog.com"),

  // Langfuse
  LANGFUSE_PUBLIC_KEY: optionalString,
  LANGFUSE_SECRET_KEY: optionalString,
  LANGFUSE_BASE_URL: optionalUrl.default("https://cloud.langfuse.com"),

  // AI Models
  ANTHROPIC_API_KEY: optionalString,
  OPENAI_API_KEY: optionalString,

  // Search & Discovery
  EXA_API_KEY: optionalString,
  TAVILY_API_KEY: optionalString,
  BRAVE_SEARCH_API_KEY: optionalString,
  GITHUB_TOKEN: optionalString,
  STACK_EXCHANGE_KEY: optionalString,

  // URL Reader Fallback
  FIRECRAWL_API_KEY: optionalString,
  JINA_READER_API_KEY: optionalString,

  // Email
  RESEND_API_KEY: optionalString,
  RESEND_FROM_EMAIL: optionalString,

  // Billing (Polar / Paddle)
  POLAR_ACCESS_TOKEN: optionalString,
  POLAR_WEBHOOK_SECRET: optionalString,
  POLAR_PRODUCT_STARTER: optionalString,
  POLAR_PRODUCT_PRO: optionalString,
  POLAR_PRODUCT_AGENCY: optionalString,
  PADDLE_API_KEY: optionalString,
  PADDLE_WEBHOOK_SECRET: optionalString,
  PADDLE_PRICE_STARTER: optionalString,
  PADDLE_PRICE_PRO: optionalString,
  PADDLE_PRICE_AGENCY: optionalString,

  // Global Launch Spend & Daily Scan Guardrails
  GLOBAL_DAILY_SCAN_CAP: optionalString,
  GLOBAL_DAILY_SPEND_CAP_CENTS: optionalString,
  SPEND_ALERT_WEBHOOK_URL: optionalUrl,
  SPEND_ALERT_WARN_RATIO: optionalString,
});

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(source: Record<string, string | undefined> = process.env): AppEnv {
  return envSchema.parse(source);
}

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}

export function requireEnv<K extends keyof AppEnv>(key: K): NonNullable<AppEnv[K]> {
  const value = getEnv()[key];
  if (!value) {
    throw new Error(`Missing required environment variable: ${String(key)}`);
  }
  return value as NonNullable<AppEnv[K]>;
}

export interface ServiceReadiness {
  supabase: boolean;
  database: boolean;
  upstashRedis: boolean;
  inngest: boolean;
  turnstile: boolean;
  sentry: boolean;
  posthog: boolean;
  langfuse: boolean;
  anthropic: boolean;
  openai: boolean;
  exa: boolean;
  searchFallback: boolean;
  urlReaderFallback: boolean;
  resend: boolean;
  billing: boolean;
}

export function getServiceReadiness(env: AppEnv = getEnv()): ServiceReadiness {
  return {
    supabase: Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
    database: Boolean(env.DATABASE_URL),
    upstashRedis: Boolean(env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN),
    inngest: Boolean(env.INNGEST_EVENT_KEY && env.INNGEST_SIGNING_KEY),
    turnstile: Boolean(env.NEXT_PUBLIC_TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY),
    sentry: Boolean(env.SENTRY_DSN || env.NEXT_PUBLIC_SENTRY_DSN),
    posthog: Boolean(env.NEXT_PUBLIC_POSTHOG_KEY),
    langfuse: Boolean(env.LANGFUSE_PUBLIC_KEY && env.LANGFUSE_SECRET_KEY),
    anthropic: Boolean(env.ANTHROPIC_API_KEY),
    openai: Boolean(env.OPENAI_API_KEY),
    exa: Boolean(env.EXA_API_KEY),
    searchFallback: Boolean(env.TAVILY_API_KEY || env.BRAVE_SEARCH_API_KEY),
    urlReaderFallback: Boolean(env.FIRECRAWL_API_KEY || env.JINA_READER_API_KEY),
    resend: Boolean(env.RESEND_API_KEY),
    billing: Boolean(
      env.POLAR_ACCESS_TOKEN
        ? env.POLAR_WEBHOOK_SECRET &&
            env.POLAR_PRODUCT_STARTER &&
            env.POLAR_PRODUCT_PRO &&
            env.POLAR_PRODUCT_AGENCY
        : env.PADDLE_API_KEY &&
            env.PADDLE_WEBHOOK_SECRET &&
            env.PADDLE_PRICE_STARTER &&
            env.PADDLE_PRICE_PRO &&
            env.PADDLE_PRICE_AGENCY
    ),
  };
}
