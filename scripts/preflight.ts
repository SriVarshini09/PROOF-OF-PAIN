import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

export type CheckGroup = "Core Launch" | "Payments & Bot Defense" | "Observability & Alerts";

export type CheckStatus = "pass" | "warn" | "fail" | "skip";

export interface EnvVarSpec {
  name: string;
  group: CheckGroup;
  required: boolean;
  secret: boolean;
  kind: "string" | "url" | "postgres_url" | "number";
  description: string;
  warnOnLocalhost?: boolean;
}

export interface EnvCheckResult {
  name: string;
  group: CheckGroup;
  required: boolean;
  status: CheckStatus;
  displayValue: string;
  message: string;
}

export interface LiveCheckResult {
  service: string;
  required: boolean;
  status: CheckStatus;
  latencyMs: number;
  message: string;
}

export interface PreflightReport {
  mode: "env-only" | "live";
  envChecks: EnvCheckResult[];
  billingSummary: EnvCheckResult;
  liveChecks: LiveCheckResult[];
  ok: boolean;
  counts: {
    pass: number;
    warn: number;
    fail: number;
    skip: number;
  };
}

export interface PostgresPingResult {
  connected: boolean;
  hasPgVector: boolean;
  error?: string;
}

export interface LiveCheckDeps {
  fetchImpl?: typeof fetch;
  pingPostgres?: (databaseUrl: string) => Promise<PostgresPingResult>;
  now?: () => number;
}

export const ENV_VAR_SPECS: readonly EnvVarSpec[] = [
  // Core Launch
  {
    name: "NEXT_PUBLIC_APP_URL",
    group: "Core Launch",
    required: true,
    secret: false,
    kind: "url",
    description: "Canonical public app URL (HTTPS in production)",
    warnOnLocalhost: true,
  },
  {
    name: "NEXT_PUBLIC_SUPABASE_URL",
    group: "Core Launch",
    required: true,
    secret: false,
    kind: "url",
    description: "Supabase project URL",
  },
  {
    name: "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    group: "Core Launch",
    required: true,
    secret: true,
    kind: "string",
    description: "Supabase publishable/anon key",
  },
  {
    name: "SUPABASE_SERVICE_ROLE_KEY",
    group: "Core Launch",
    required: true,
    secret: true,
    kind: "string",
    description: "Supabase server-side service role key",
  },
  {
    name: "DATABASE_URL",
    group: "Core Launch",
    required: true,
    secret: true,
    kind: "postgres_url",
    description: "PostgreSQL connection string (with pgvector enabled)",
  },
  {
    name: "UPSTASH_REDIS_REST_URL",
    group: "Core Launch",
    required: true,
    secret: false,
    kind: "url",
    description: "Upstash Redis REST endpoint",
  },
  {
    name: "UPSTASH_REDIS_REST_TOKEN",
    group: "Core Launch",
    required: true,
    secret: true,
    kind: "string",
    description: "Upstash Redis REST token",
  },
  {
    name: "INNGEST_EVENT_KEY",
    group: "Core Launch",
    required: true,
    secret: true,
    kind: "string",
    description: "Inngest event key for scan/run & radar crons",
  },
  {
    name: "INNGEST_SIGNING_KEY",
    group: "Core Launch",
    required: true,
    secret: true,
    kind: "string",
    description: "Inngest webhook signing key",
  },
  {
    name: "ANTHROPIC_API_KEY",
    group: "Core Launch",
    required: true,
    secret: true,
    kind: "string",
    description: "Anthropic API key (Sonnet ICP/Audit + Haiku batch scoring)",
  },
  {
    name: "OPENAI_API_KEY",
    group: "Core Launch",
    required: true,
    secret: true,
    kind: "string",
    description: "OpenAI API key (text-embedding-3-small clustering/dedupe)",
  },
  {
    name: "EXA_API_KEY",
    group: "Core Launch",
    required: true,
    secret: true,
    kind: "string",
    description: "Exa primary non-social semantic search key",
  },
  {
    name: "TAVILY_API_KEY",
    group: "Core Launch",
    required: false,
    secret: true,
    kind: "string",
    description: "Recommended search fallback if Exa degrades",
  },
  {
    name: "BRAVE_SEARCH_API_KEY",
    group: "Core Launch",
    required: false,
    secret: true,
    kind: "string",
    description: "Alternative search fallback",
  },
  {
    name: "GITHUB_TOKEN",
    group: "Core Launch",
    required: false,
    secret: true,
    kind: "string",
    description: "Recommended for higher GitHub GraphQL & Competitor Graveyard limits",
  },
  {
    name: "STACK_EXCHANGE_KEY",
    group: "Core Launch",
    required: false,
    secret: true,
    kind: "string",
    description: "Recommended for higher Stack Exchange v2.3 quota",
  },
  {
    name: "FIRECRAWL_API_KEY",
    group: "Core Launch",
    required: false,
    secret: true,
    kind: "string",
    description: "URL reader fallback for JS-rendered SPAs (<300 chars native fetch)",
  },
  {
    name: "JINA_READER_API_KEY",
    group: "Core Launch",
    required: false,
    secret: true,
    kind: "string",
    description: "Secondary URL reader fallback",
  },

  // Payments & Bot Defense
  {
    name: "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
    group: "Payments & Bot Defense",
    required: true,
    secret: false,
    kind: "string",
    description: "Cloudflare Turnstile public site key",
  },
  {
    name: "TURNSTILE_SECRET_KEY",
    group: "Payments & Bot Defense",
    required: true,
    secret: true,
    kind: "string",
    description: "Cloudflare Turnstile server-side secret key",
  },
  {
    name: "POLAR_ACCESS_TOKEN",
    group: "Payments & Bot Defense",
    required: false,
    secret: true,
    kind: "string",
    description: "Polar.sh API token (configure Polar OR Paddle for live billing)",
  },
  {
    name: "POLAR_WEBHOOK_SECRET",
    group: "Payments & Bot Defense",
    required: false,
    secret: true,
    kind: "string",
    description: "Polar.sh webhook signing secret for /api/webhooks/billing",
  },
  {
    name: "PADDLE_API_KEY",
    group: "Payments & Bot Defense",
    required: false,
    secret: true,
    kind: "string",
    description: "Paddle API key (alternative to Polar.sh)",
  },
  {
    name: "PADDLE_WEBHOOK_SECRET",
    group: "Payments & Bot Defense",
    required: false,
    secret: true,
    kind: "string",
    description: "Paddle webhook signing secret for /api/webhooks/billing",
  },

  // Observability & Alerts
  {
    name: "RESEND_API_KEY",
    group: "Observability & Alerts",
    required: false,
    secret: true,
    kind: "string",
    description: "Resend API key for transactional emails & Weekly Radar digests",
  },
  {
    name: "RESEND_FROM_EMAIL",
    group: "Observability & Alerts",
    required: false,
    secret: false,
    kind: "string",
    description: "Verified sender address (e.g. hello@proofofpain.app)",
  },
  {
    name: "NEXT_PUBLIC_SENTRY_DSN",
    group: "Observability & Alerts",
    required: false,
    secret: false,
    kind: "url",
    description: "Sentry browser DSN",
  },
  {
    name: "SENTRY_DSN",
    group: "Observability & Alerts",
    required: false,
    secret: false,
    kind: "url",
    description: "Sentry server/worker DSN",
  },
  {
    name: "NEXT_PUBLIC_POSTHOG_KEY",
    group: "Observability & Alerts",
    required: false,
    secret: true,
    kind: "string",
    description: "PostHog analytics project key",
  },
  {
    name: "LANGFUSE_PUBLIC_KEY",
    group: "Observability & Alerts",
    required: false,
    secret: true,
    kind: "string",
    description: "Langfuse LLM telemetry public key",
  },
  {
    name: "LANGFUSE_SECRET_KEY",
    group: "Observability & Alerts",
    required: false,
    secret: true,
    kind: "string",
    description: "Langfuse LLM telemetry secret key",
  },
  {
    name: "GLOBAL_DAILY_SCAN_CAP",
    group: "Observability & Alerts",
    required: false,
    secret: false,
    kind: "number",
    description: "Optional global daily fresh-scan ceiling",
  },
  {
    name: "GLOBAL_DAILY_SPEND_CAP_CENTS",
    group: "Observability & Alerts",
    required: false,
    secret: false,
    kind: "number",
    description: "Optional global daily AI spend ceiling in cents",
  },
  {
    name: "SPEND_ALERT_WEBHOOK_URL",
    group: "Observability & Alerts",
    required: false,
    secret: true,
    kind: "url",
    description: "Slack/webhook URL for launch spend alerts",
  },
];

export function redactEnvValue(raw: string | undefined, secret: boolean): string {
  const value = raw?.trim();
  if (!value) {
    return "(not set)";
  }
  if (secret) {
    return `[REDACTED · ${value.length} chars]`;
  }
  try {
    const parsed = new URL(value);
    if (parsed.username || parsed.password) {
      parsed.username = "***";
      parsed.password = "***";
      return parsed.toString();
    }
    return value;
  } catch {
    return value;
  }
}

export function sanitizeErrorMessage(
  message: string,
  env: Record<string, string | undefined>
): string {
  let cleaned = message;
  for (const spec of ENV_VAR_SPECS) {
    if (!spec.secret) continue;
    const val = env[spec.name]?.trim();
    if (val && val.length >= 4 && cleaned.includes(val)) {
      cleaned = cleaned.split(val).join("[REDACTED]");
    }
  }
  return cleaned;
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function isValidPostgresUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "postgres:" || parsed.protocol === "postgresql:";
  } catch {
    return false;
  }
}

export function evaluateEnvChecks(env: Record<string, string | undefined>): {
  envChecks: EnvCheckResult[];
  billingSummary: EnvCheckResult;
} {
  const envChecks: EnvCheckResult[] = ENV_VAR_SPECS.map((spec) => {
    const raw = env[spec.name]?.trim();
    const displayValue = redactEnvValue(raw, spec.secret);

    if (!raw) {
      if (spec.required) {
        return {
          name: spec.name,
          group: spec.group,
          required: true,
          status: "fail",
          displayValue,
          message: `Missing required variable — ${spec.description}`,
        };
      }
      return {
        name: spec.name,
        group: spec.group,
        required: false,
        status: "warn",
        displayValue,
        message: `Optional — ${spec.description}`,
      };
    }

    if (spec.kind === "url" && !isValidHttpUrl(raw)) {
      return {
        name: spec.name,
        group: spec.group,
        required: spec.required,
        status: "fail",
        displayValue,
        message: "Invalid HTTP(S) URL format",
      };
    }

    if (spec.kind === "postgres_url" && !isValidPostgresUrl(raw)) {
      return {
        name: spec.name,
        group: spec.group,
        required: spec.required,
        status: "fail",
        displayValue,
        message: "Must be a valid postgres:// or postgresql:// connection string",
      };
    }

    if (spec.kind === "number" && (!Number.isFinite(Number(raw)) || Number(raw) <= 0)) {
      return {
        name: spec.name,
        group: spec.group,
        required: spec.required,
        status: "fail",
        displayValue,
        message: "Must be a positive number",
      };
    }

    if (spec.warnOnLocalhost) {
      try {
        const host = new URL(raw).hostname;
        if (host === "localhost" || host === "127.0.0.1") {
          return {
            name: spec.name,
            group: spec.group,
            required: spec.required,
            status: "warn",
            displayValue,
            message: "Points to localhost — set your production HTTPS domain before launch",
          };
        }
      } catch {
        // Already validated above
      }
    }

    return {
      name: spec.name,
      group: spec.group,
      required: spec.required,
      status: "pass",
      displayValue,
      message: "Configured",
    };
  });

  const hasPolarToken = Boolean(env.POLAR_ACCESS_TOKEN?.trim());
  const hasPolarSecret = Boolean(env.POLAR_WEBHOOK_SECRET?.trim());
  const hasPaddleKey = Boolean(env.PADDLE_API_KEY?.trim());
  const hasPaddleSecret = Boolean(env.PADDLE_WEBHOOK_SECRET?.trim());

  const polarComplete = hasPolarToken && hasPolarSecret;
  const paddleComplete = hasPaddleKey && hasPaddleSecret;
  const polarPartial = hasPolarToken !== hasPolarSecret;
  const paddlePartial = hasPaddleKey !== hasPaddleSecret;

  let billingSummary: EnvCheckResult;
  if (polarPartial || paddlePartial) {
    const partialName = polarPartial ? "Polar.sh" : "Paddle";
    billingSummary = {
      name: "BILLING_PROVIDER_PAIR",
      group: "Payments & Bot Defense",
      required: true,
      status: "fail",
      displayValue: `${partialName} incomplete`,
      message: `${partialName} requires both API token and webhook secret to verify /api/webhooks/billing`,
    };
  } else if (polarComplete || paddleComplete) {
    const prefix = polarComplete ? "POLAR_PRODUCT" : "PADDLE_PRICE";
    const missing = ["STARTER", "PRO", "AGENCY"]
      .map((tier) => `${prefix}_${tier}`)
      .filter((name) => !env[name]?.trim());
    const active = [polarComplete ? "Polar.sh" : null, paddleComplete ? "Paddle" : null]
      .filter(Boolean)
      .join(" + ");
    billingSummary = {
      name: "BILLING_PROVIDER_PAIR",
      group: "Payments & Bot Defense",
      required: true,
      status: missing.length ? "fail" : "pass",
      displayValue: active,
      message: missing.length
        ? `Missing checkout catalog IDs: ${missing.join(", ")}`
        : `Checkout and webhook configuration present (${active})`,
    };
  } else {
    billingSummary = {
      name: "BILLING_PROVIDER_PAIR",
      group: "Payments & Bot Defense",
      required: false,
      status: "warn",
      displayValue: "disabled",
      message: "Neither Polar.sh nor Paddle configured — production checkout disabled",
    };
  }

  return { envChecks, billingSummary };
}

async function defaultPingPostgres(databaseUrl: string): Promise<PostgresPingResult> {
  const sql = postgres(databaseUrl, {
    max: 1,
    connect_timeout: 5,
    idle_timeout: 2,
    prepare: false,
  });
  try {
    await sql`SELECT 1 AS ok`;
    const rows = await sql`SELECT extname FROM pg_extension WHERE extname = 'vector'`;
    return {
      connected: true,
      hasPgVector: rows.length > 0,
    };
  } catch (err) {
    return {
      connected: false,
      hasPgVector: false,
      error: err instanceof Error ? err.message : String(err),
    };
  } finally {
    await sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

export async function runLiveChecks(
  env: Record<string, string | undefined>,
  deps: LiveCheckDeps = {}
): Promise<LiveCheckResult[]> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const pingPostgres = deps.pingPostgres ?? defaultPingPostgres;
  const now = deps.now ?? (() => Date.now());

  const results: LiveCheckResult[] = [];

  // 1. Postgres SELECT 1 + pgvector
  const pgStart = now();
  const dbUrl = env.DATABASE_URL?.trim();
  if (!dbUrl) {
    results.push({
      service: "Postgres + pgvector",
      required: true,
      status: "fail",
      latencyMs: now() - pgStart,
      message: "Skipped — DATABASE_URL is not set",
    });
  } else {
    const pg = await pingPostgres(dbUrl);
    if (!pg.connected) {
      results.push({
        service: "Postgres + pgvector",
        required: true,
        status: "fail",
        latencyMs: now() - pgStart,
        message: `Connection failed: ${sanitizeErrorMessage(pg.error ?? "unknown error", env)}`,
      });
    } else if (!pg.hasPgVector) {
      results.push({
        service: "Postgres + pgvector",
        required: true,
        status: "fail",
        latencyMs: now() - pgStart,
        message: "Connected (SELECT 1 ok), but pgvector extension is NOT installed",
      });
    } else {
      results.push({
        service: "Postgres + pgvector",
        required: true,
        status: "pass",
        latencyMs: now() - pgStart,
        message: "SELECT 1 ok · pgvector extension active",
      });
    }
  }

  // 2. Upstash Redis PING
  const redisStart = now();
  const redisUrl = env.UPSTASH_REDIS_REST_URL?.trim();
  const redisToken = env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!redisUrl || !redisToken) {
    results.push({
      service: "Upstash Redis",
      required: true,
      status: "fail",
      latencyMs: now() - redisStart,
      message: "Skipped — UPSTASH_REDIS_REST_URL or UPSTASH_REDIS_REST_TOKEN missing",
    });
  } else {
    try {
      const res = await fetchImpl(`${redisUrl.replace(/\/+$/, "")}/ping`, {
        method: "GET",
        headers: { Authorization: `Bearer ${redisToken}` },
        signal: AbortSignal.timeout(5000),
      });
      const body = (await res.json().catch(() => ({}))) as { result?: string };
      if (res.ok && body.result === "PONG") {
        results.push({
          service: "Upstash Redis",
          required: true,
          status: "pass",
          latencyMs: now() - redisStart,
          message: "PING -> PONG",
        });
      } else {
        results.push({
          service: "Upstash Redis",
          required: true,
          status: "fail",
          latencyMs: now() - redisStart,
          message: `Unexpected response (HTTP ${res.status})`,
        });
      }
    } catch (err) {
      results.push({
        service: "Upstash Redis",
        required: true,
        status: "fail",
        latencyMs: now() - redisStart,
        message: sanitizeErrorMessage(err instanceof Error ? err.message : String(err), env),
      });
    }
  }

  // 3. Anthropic API auth reachability
  results.push(
    await runHttpAuthCheck({
      service: "Anthropic API",
      required: true,
      apiKey: env.ANTHROPIC_API_KEY?.trim(),
      url: "https://api.anthropic.com/v1/models",
      method: "GET",
      headers: (key) => ({
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      }),
      fetchImpl,
      now,
      env,
    })
  );

  // 4. OpenAI API auth reachability
  results.push(
    await runHttpAuthCheck({
      service: "OpenAI API",
      required: true,
      apiKey: env.OPENAI_API_KEY?.trim(),
      url: "https://api.openai.com/v1/models",
      method: "GET",
      headers: (key) => ({
        Authorization: `Bearer ${key}`,
      }),
      fetchImpl,
      now,
      env,
    })
  );

  // 5. Exa API auth reachability
  results.push(
    await runHttpAuthCheck({
      service: "Exa Search API",
      required: true,
      apiKey: env.EXA_API_KEY?.trim(),
      url: "https://api.exa.ai/search",
      method: "POST",
      headers: (key) => ({
        "x-api-key": key,
        "Content-Type": "application/json",
      }),
      body: JSON.stringify({ query: "proof of pain healthcheck", numResults: 1 }),
      accept400AsAuthed: true,
      fetchImpl,
      now,
      env,
    })
  );

  // 6. Resend API auth reachability (optional)
  results.push(
    await runHttpAuthCheck({
      service: "Resend Email API",
      required: false,
      apiKey: env.RESEND_API_KEY?.trim(),
      url: "https://api.resend.com/domains",
      method: "GET",
      headers: (key) => ({
        Authorization: `Bearer ${key}`,
      }),
      fetchImpl,
      now,
      env,
    })
  );

  return results;
}

async function runHttpAuthCheck(params: {
  service: string;
  required: boolean;
  apiKey: string | undefined;
  url: string;
  method: "GET" | "POST";
  headers: (key: string) => Record<string, string>;
  body?: string;
  accept400AsAuthed?: boolean;
  fetchImpl: typeof fetch;
  now: () => number;
  env: Record<string, string | undefined>;
}): Promise<LiveCheckResult> {
  const start = params.now();
  if (!params.apiKey) {
    return {
      service: params.service,
      required: params.required,
      status: params.required ? "fail" : "skip",
      latencyMs: params.now() - start,
      message: params.required ? "Skipped — API key not configured" : "Optional — API key not set",
    };
  }

  try {
    const res = await params.fetchImpl(params.url, {
      method: params.method,
      headers: params.headers(params.apiKey),
      body: params.body,
      signal: AbortSignal.timeout(5000),
    });

    if (res.ok || (params.accept400AsAuthed && res.status === 400)) {
      return {
        service: params.service,
        required: params.required,
        status: "pass",
        latencyMs: params.now() - start,
        message: `Authenticated & reachable (HTTP ${res.status})`,
      };
    }

    if (res.status === 429) {
      return {
        service: params.service,
        required: params.required,
        status: "warn",
        latencyMs: params.now() - start,
        message: "Reachable & authenticated, but rate-limited (HTTP 429)",
      };
    }

    if (res.status === 401 || res.status === 403) {
      return {
        service: params.service,
        required: params.required,
        status: "fail",
        latencyMs: params.now() - start,
        message: `Authentication rejected (HTTP ${res.status})`,
      };
    }

    return {
      service: params.service,
      required: params.required,
      status: "fail",
      latencyMs: params.now() - start,
      message: `Service returned HTTP ${res.status}`,
    };
  } catch (err) {
    return {
      service: params.service,
      required: params.required,
      status: "fail",
      latencyMs: params.now() - start,
      message: sanitizeErrorMessage(err instanceof Error ? err.message : String(err), params.env),
    };
  }
}

export async function runPreflight(options: {
  env?: Record<string, string | undefined>;
  live?: boolean;
  deps?: LiveCheckDeps;
}): Promise<PreflightReport> {
  const env = options.env ?? process.env;
  const live = Boolean(options.live);

  const { envChecks, billingSummary } = evaluateEnvChecks(env);
  const liveChecks = live ? await runLiveChecks(env, options.deps) : [];

  const allStatuses: CheckStatus[] = [
    ...envChecks.map((c) => c.status),
    billingSummary.status,
    ...liveChecks.map((c) => c.status),
  ];

  const counts = {
    pass: allStatuses.filter((s) => s === "pass").length,
    warn: allStatuses.filter((s) => s === "warn").length,
    fail: allStatuses.filter((s) => s === "fail").length,
    skip: allStatuses.filter((s) => s === "skip").length,
  };

  const hasRequiredEnvFailure =
    envChecks.some((c) => c.status === "fail") || billingSummary.status === "fail";
  const hasRequiredLiveFailure = liveChecks.some((c) => c.required && c.status === "fail");

  return {
    mode: live ? "live" : "env-only",
    envChecks,
    billingSummary,
    liveChecks,
    ok: !hasRequiredEnvFailure && !hasRequiredLiveFailure,
    counts,
  };
}

const STATUS_BADGE: Record<CheckStatus, string> = {
  pass: "PASS",
  warn: "WARN",
  fail: "FAIL",
  skip: "SKIP",
};

export function formatPreflightReport(report: PreflightReport): string {
  const lines: string[] = [];
  lines.push("================================================================");
  lines.push(` Proof of Pain — Production Preflight (${report.mode})`);
  lines.push("================================================================");

  const groups: CheckGroup[] = ["Core Launch", "Payments & Bot Defense", "Observability & Alerts"];

  for (const group of groups) {
    lines.push("");
    lines.push(`[${group}]`);
    const items = report.envChecks.filter((c) => c.group === group);
    if (group === "Payments & Bot Defense") {
      items.push(report.billingSummary);
    }
    for (const item of items) {
      const reqTag = item.required ? "REQ" : "OPT";
      lines.push(
        `  [${STATUS_BADGE[item.status]}] (${reqTag}) ${item.name.padEnd(32)} ${item.displayValue} — ${item.message}`
      );
    }
  }

  if (report.liveChecks.length > 0) {
    lines.push("");
    lines.push("[Live Service Reachability]");
    for (const check of report.liveChecks) {
      const reqTag = check.required ? "REQ" : "OPT";
      lines.push(
        `  [${STATUS_BADGE[check.status]}] (${reqTag}) ${check.service.padEnd(24)} ${String(check.latencyMs).padStart(4)}ms — ${check.message}`
      );
    }
  }

  lines.push("");
  lines.push("----------------------------------------------------------------");
  lines.push(
    `Summary: ${report.counts.pass} pass · ${report.counts.warn} warn · ${report.counts.fail} fail · ${report.counts.skip} skip`
  );
  lines.push(
    report.ok
      ? "VERDICT: READY FOR PRODUCTION LAUNCH"
      : "VERDICT: BLOCKED — resolve all [FAIL] checks before deploying"
  );
  lines.push("----------------------------------------------------------------");
  return lines.join("\n");
}

export function loadLocalEnvFiles(cwd: string = process.cwd()): void {
  const candidates = [".env.local", ".env"];
  for (const file of candidates) {
    const fullPath = path.join(cwd, file);
    if (!fs.existsSync(fullPath)) continue;
    const raw = fs.readFileSync(fullPath, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIndex = trimmed.indexOf("=");
      if (eqIndex <= 0) continue;
      const key = trimmed.slice(0, eqIndex).trim();
      let value = trimmed.slice(eqIndex + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
  }
}

async function main(): Promise<void> {
  loadLocalEnvFiles();
  const args = new Set(process.argv.slice(2));
  const live = args.has("--live");
  const json = args.has("--json");

  const report = await runPreflight({ live });
  if (json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(formatPreflightReport(report));
  }
  process.exitCode = report.ok ? 0 : 1;
}

const isMain =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  void main();
}
