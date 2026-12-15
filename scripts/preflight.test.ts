import { describe, expect, it, vi } from "vitest";
import {
  evaluateEnvChecks,
  formatPreflightReport,
  redactEnvValue,
  runPreflight,
  sanitizeErrorMessage,
} from "./preflight";

function buildFullValidEnv(): Record<string, string> {
  return {
    NEXT_PUBLIC_APP_URL: "https://proofofpain.app",
    NEXT_PUBLIC_SUPABASE_URL: "https://proj.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "sb_anon_secret_value_123456",
    SUPABASE_SERVICE_ROLE_KEY: "sb_service_role_secret_987654",
    DATABASE_URL: "postgresql://postgres:supersecretpw@db.proj.supabase.co:5432/postgres",
    UPSTASH_REDIS_REST_URL: "https://us1-redis.upstash.io",
    UPSTASH_REDIS_REST_TOKEN: "upstash_token_secret_abcde",
    INNGEST_EVENT_KEY: "inngest_event_secret_xyz",
    INNGEST_SIGNING_KEY: "signkey-prod-secret-777",
    ANTHROPIC_API_KEY: "sk-ant-api03-supersecretkey",
    OPENAI_API_KEY: "sk-proj-openaisupersecret",
    EXA_API_KEY: "exa-live-secret-token-444",
    NEXT_PUBLIC_TURNSTILE_SITE_KEY: "0x4AAAAAAA_public_site_key",
    TURNSTILE_SECRET_KEY: "0x4AAAAAAA_turnstile_secret_key",
    POLAR_ACCESS_TOKEN: "polar_oat_secret_token_999",
    POLAR_PRODUCT_STARTER: "starter-fixture",
    POLAR_PRODUCT_PRO: "pro-fixture",
    POLAR_PRODUCT_AGENCY: "agency-fixture",
    POLAR_WEBHOOK_SECRET: "whsec_polar_secret_888",
    RESEND_API_KEY: "re_resend_secret_555",
    RESEND_FROM_EMAIL: "hello@proofofpain.app",
  };
}

describe("scripts/preflight", () => {
  it("reports missing required variables as fail and optional ones as warn", () => {
    const { envChecks, billingSummary } = evaluateEnvChecks({});

    const coreFails = envChecks.filter((c) => c.group === "Core Launch" && c.status === "fail");
    expect(coreFails.length).toBeGreaterThanOrEqual(12);
    expect(coreFails.map((c) => c.name)).toContain("DATABASE_URL");
    expect(coreFails.map((c) => c.name)).toContain("ANTHROPIC_API_KEY");
    expect(coreFails.map((c) => c.name)).toContain("EXA_API_KEY");

    const optionalWarns = envChecks.filter((c) => !c.required && c.status === "warn");
    expect(optionalWarns.map((c) => c.name)).toContain("TAVILY_API_KEY");
    expect(optionalWarns.map((c) => c.name)).toContain("RESEND_API_KEY");

    expect(billingSummary.status).toBe("warn");
  });

  it("fails an incomplete checkout catalog", () => {
    const { billingSummary } = evaluateEnvChecks({
      POLAR_ACCESS_TOKEN: "fixture",
      POLAR_WEBHOOK_SECRET: "fixture",
    });
    expect(billingSummary.status).toBe("fail");
    expect(billingSummary.message).toContain("POLAR_PRODUCT_PRO");
  });

  it("never prints secret values in redacted display or formatted output", async () => {
    const env = buildFullValidEnv();
    const report = await runPreflight({ env, live: false });
    const formatted = formatPreflightReport(report);

    expect(report.ok).toBe(true);
    expect(formatted).toContain("[Core Launch]");
    expect(formatted).toContain("[Payments & Bot Defense]");
    expect(formatted).toContain("[Observability & Alerts]");
    expect(formatted).toContain("READY FOR PRODUCTION LAUNCH");

    const secretValues = [
      env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      env.SUPABASE_SERVICE_ROLE_KEY,
      env.DATABASE_URL,
      "supersecretpw",
      env.UPSTASH_REDIS_REST_TOKEN,
      env.INNGEST_EVENT_KEY,
      env.INNGEST_SIGNING_KEY,
      env.ANTHROPIC_API_KEY,
      env.OPENAI_API_KEY,
      env.EXA_API_KEY,
      env.TURNSTILE_SECRET_KEY,
      env.POLAR_ACCESS_TOKEN,
      env.POLAR_WEBHOOK_SECRET,
      env.RESEND_API_KEY,
    ];

    for (const secret of secretValues) {
      expect(formatted).not.toContain(secret);
    }

    expect(redactEnvValue("https://user:pass@example.com/path", false)).toBe(
      "https://***:***@example.com/path"
    );
    expect(sanitizeErrorMessage(`Failed with key ${env.ANTHROPIC_API_KEY}`, env)).toBe(
      "Failed with key [REDACTED]"
    );
  });

  it("classifies localhost NEXT_PUBLIC_APP_URL as warn and partial billing pair as fail", async () => {
    const env = {
      ...buildFullValidEnv(),
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
    };
    delete (env as Record<string, string | undefined>).POLAR_WEBHOOK_SECRET;

    const report = await runPreflight({ env, live: false });
    const appUrlCheck = report.envChecks.find((c) => c.name === "NEXT_PUBLIC_APP_URL");
    expect(appUrlCheck?.status).toBe("warn");
    expect(report.billingSummary.status).toBe("fail");
    expect(report.ok).toBe(false);
  });

  it("validates invalid DATABASE_URL and URL formats as fail", () => {
    const env = {
      ...buildFullValidEnv(),
      DATABASE_URL: "mysql://invalid-db-url",
      NEXT_PUBLIC_SUPABASE_URL: "not-a-url",
    };

    const { envChecks } = evaluateEnvChecks(env);
    expect(envChecks.find((c) => c.name === "DATABASE_URL")?.status).toBe("fail");
    expect(envChecks.find((c) => c.name === "NEXT_PUBLIC_SUPABASE_URL")?.status).toBe("fail");
  });

  it("passes --live mode when Postgres+pgvector, Upstash, Anthropic, OpenAI, Exa, and Resend succeed", async () => {
    const env = buildFullValidEnv();
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith("/ping")) {
        return new Response(JSON.stringify({ result: "PONG" }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const report = await runPreflight({
      env,
      live: true,
      deps: {
        fetchImpl: fetchMock as unknown as typeof fetch,
        pingPostgres: async () => ({ connected: true, hasPgVector: true }),
      },
    });

    expect(report.mode).toBe("live");
    expect(report.ok).toBe(true);
    expect(report.liveChecks).toHaveLength(6);
    expect(report.liveChecks.every((c) => c.status === "pass")).toBe(true);
  });

  it("fails --live mode when pgvector extension is missing or a core API rejects auth", async () => {
    const env = buildFullValidEnv();
    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.includes("anthropic.com")) {
        return new Response("unauthorized", { status: 401 });
      }
      if (url.endsWith("/ping")) {
        return new Response(JSON.stringify({ result: "PONG" }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const report = await runPreflight({
      env,
      live: true,
      deps: {
        fetchImpl: fetchMock as unknown as typeof fetch,
        pingPostgres: async () => ({ connected: true, hasPgVector: false }),
      },
    });

    expect(report.ok).toBe(false);
    expect(report.liveChecks.find((c) => c.service === "Postgres + pgvector")?.status).toBe("fail");
    expect(report.liveChecks.find((c) => c.service === "Anthropic API")?.status).toBe("fail");
  });

  it("does not fail overall readiness if optional Resend is unset in --live mode", async () => {
    const env = buildFullValidEnv();
    delete (env as Record<string, string | undefined>).RESEND_API_KEY;

    const fetchMock = vi.fn(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith("/ping")) {
        return new Response(JSON.stringify({ result: "PONG" }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const report = await runPreflight({
      env,
      live: true,
      deps: {
        fetchImpl: fetchMock as unknown as typeof fetch,
        pingPostgres: async () => ({ connected: true, hasPgVector: true }),
      },
    });

    expect(report.ok).toBe(true);
    expect(report.liveChecks.find((c) => c.service === "Resend Email API")?.status).toBe("skip");
  });
});
