import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  checkEnvironment,
  formatEnvCheckReport,
  parseEnvFileContent,
} from "../check";

function makeValidEnv(
  overrides: Record<string, string | undefined> = {}
): Record<string, string | undefined> {
  return {
    ANTHROPIC_API_KEY: "sk-ant-api03-super-secret-anthropic-value",
    NEXT_PUBLIC_SUPABASE_URL: "https://example-project.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9-anon-secret",
    SUPABASE_SERVICE_ROLE_KEY: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9-service-role-secret",
    INNGEST_EVENT_KEY: "inngest-event-secret-9999",
    INNGEST_SIGNING_KEY: "signkey-prod-secret-8888",
    STRIPE_SECRET_KEY: "sk_live_super_secret_stripe_key_1234",
    STRIPE_WEBHOOK_SECRET: "whsec_super_secret_webhook_5678",
    STRIPE_PRICE_SINGLE: "price_single_123456",
    STRIPE_PRICE_THREE: "price_three_789012",
    GITHUB_TOKEN: "ghp_super_secret_github_token_abcd",
    STACKEXCHANGE_KEY: "se_super_secret_key_efgh",
    EXA_API_KEY: "exa_super_secret_key_ijkl",
    FETCHER_HN_ENABLED: "true",
    FETCHER_GITHUB_ENABLED: "true",
    FETCHER_STACKEXCHANGE_ENABLED: "true",
    FETCHER_WEB_ENABLED: "true",
    FETCHER_EXA_ENABLED: "true",
    ...overrides,
  };
}

describe("checkEnvironment", () => {
  it("passes with zero errors and zero warnings for a full valid env", () => {
    const report = checkEnvironment(makeValidEnv());

    expect(report.ok).toBe(true);
    expect(report.errors).toHaveLength(0);
    expect(report.warnings).toHaveLength(0);
    expect(report.items).toHaveLength(18);
    expect(report.items.every((item) => item.status === "ok")).toBe(true);
  });

  it("accepts http://localhost for NEXT_PUBLIC_SUPABASE_URL", () => {
    const report = checkEnvironment(
      makeValidEnv({ NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321" })
    );

    expect(report.ok).toBe(true);
    expect(report.errors).toHaveLength(0);
  });

  it("fails when required core or Stripe vars are missing", () => {
    const report = checkEnvironment(
      makeValidEnv({
        ANTHROPIC_API_KEY: undefined,
        NEXT_PUBLIC_SUPABASE_URL: "",
        INNGEST_SIGNING_KEY: "   ",
        STRIPE_SECRET_KEY: undefined,
        STRIPE_PRICE_SINGLE: undefined,
      })
    );

    expect(report.ok).toBe(false);
    const errorKeys = report.errors.map((e) => e.key);
    expect(errorKeys).toEqual(
      expect.arrayContaining([
        "ANTHROPIC_API_KEY",
        "NEXT_PUBLIC_SUPABASE_URL",
        "INNGEST_SIGNING_KEY",
        "STRIPE_SECRET_KEY",
        "STRIPE_PRICE_SINGLE",
      ])
    );
    expect(report.errors).toHaveLength(5);
  });

  it("reports format errors for malformed URL and Stripe prefixes", () => {
    const report = checkEnvironment(
      makeValidEnv({
        NEXT_PUBLIC_SUPABASE_URL: "http://example.com",
        STRIPE_SECRET_KEY: "pk_live_wrong_prefix",
        STRIPE_WEBHOOK_SECRET: "wrong_webhook_prefix",
        STRIPE_PRICE_SINGLE: "prod_wrong_prefix",
        STRIPE_PRICE_THREE: "plan_wrong_prefix",
      })
    );

    expect(report.ok).toBe(false);
    expect(report.errors.map((e) => e.key)).toEqual([
      "NEXT_PUBLIC_SUPABASE_URL",
      "STRIPE_SECRET_KEY",
      "STRIPE_WEBHOOK_SECRET",
      "STRIPE_PRICE_SINGLE",
      "STRIPE_PRICE_THREE",
    ]);
  });

  it("emits a warning (not error) when ANTHROPIC_API_KEY has an unexpected prefix", () => {
    const report = checkEnvironment(
      makeValidEnv({ ANTHROPIC_API_KEY: "custom-proxy-key-12345" })
    );

    expect(report.ok).toBe(true);
    expect(report.errors).toHaveLength(0);
    expect(report.warnings).toHaveLength(1);
    expect(report.warnings[0]?.key).toBe("ANTHROPIC_API_KEY");
  });

  it("warns when GITHUB_TOKEN is missing and GitHub fetcher is enabled", () => {
    const report = checkEnvironment(
      makeValidEnv({
        GITHUB_TOKEN: undefined,
        FETCHER_GITHUB_ENABLED: undefined,
      })
    );

    expect(report.ok).toBe(true);
    expect(report.errors).toHaveLength(0);
    expect(report.warnings).toHaveLength(1);
    expect(report.warnings[0]?.key).toBe("GITHUB_TOKEN");

    const item = report.items.find((i) => i.key === "GITHUB_TOKEN");
    expect(item?.status).toBe("warning");
  });

  it("suppresses GITHUB_TOKEN warning and marks disabled when FETCHER_GITHUB_ENABLED is false or 0", () => {
    for (const disabledVal of ["false", "FALSE", "0"]) {
      const report = checkEnvironment(
        makeValidEnv({
          GITHUB_TOKEN: undefined,
          FETCHER_GITHUB_ENABLED: disabledVal,
        })
      );

      expect(report.ok).toBe(true);
      expect(report.errors).toHaveLength(0);
      expect(report.warnings).toHaveLength(0);

      const tokenItem = report.items.find((i) => i.key === "GITHUB_TOKEN");
      expect(tokenItem?.status).toBe("disabled");

      const toggleItem = report.items.find(
        (i) => i.key === "FETCHER_GITHUB_ENABLED"
      );
      expect(toggleItem?.status).toBe("disabled");
    }
  });

  it("marks STACKEXCHANGE_KEY as optional when unset and disabled when fetcher is disabled", () => {
    const unsetReport = checkEnvironment(
      makeValidEnv({ STACKEXCHANGE_KEY: undefined })
    );
    expect(unsetReport.ok).toBe(true);
    expect(unsetReport.warnings).toHaveLength(0);
    expect(
      unsetReport.items.find((i) => i.key === "STACKEXCHANGE_KEY")?.status
    ).toBe("optional");

    const disabledReport = checkEnvironment(
      makeValidEnv({
        STACKEXCHANGE_KEY: undefined,
        FETCHER_STACKEXCHANGE_ENABLED: "false",
      })
    );
    expect(disabledReport.ok).toBe(true);
    expect(disabledReport.warnings).toHaveLength(0);
    expect(
      disabledReport.items.find((i) => i.key === "STACKEXCHANGE_KEY")?.status
    ).toBe("disabled");
  });

  it("marks EXA_API_KEY as optional when unset and disabled when fetcher is disabled", () => {
    const unsetReport = checkEnvironment(
      makeValidEnv({ EXA_API_KEY: undefined })
    );
    expect(unsetReport.ok).toBe(true);
    expect(unsetReport.errors).toHaveLength(0);
    expect(unsetReport.warnings).toHaveLength(0);
    expect(
      unsetReport.items.find((i) => i.key === "EXA_API_KEY")?.status
    ).toBe("optional");

    const disabledReport = checkEnvironment(
      makeValidEnv({
        EXA_API_KEY: undefined,
        FETCHER_EXA_ENABLED: "false",
      })
    );
    expect(disabledReport.ok).toBe(true);
    expect(disabledReport.errors).toHaveLength(0);
    expect(disabledReport.warnings).toHaveLength(0);
    expect(
      disabledReport.items.find((i) => i.key === "EXA_API_KEY")?.status
    ).toBe("disabled");
  });

  it("never leaks any secret values in report data or formatEnvCheckReport output", () => {
    const secrets = {
      ANTHROPIC_API_KEY: "bad-prefix-SECRET_ANTHROPIC_9911",
      NEXT_PUBLIC_SUPABASE_URL: "http://not-https-SECRET_SUPABASE_URL_2233",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "SECRET_SUPABASE_ANON_4455",
      SUPABASE_SERVICE_ROLE_KEY: "SECRET_SERVICE_ROLE_6677",
      INNGEST_EVENT_KEY: "SECRET_INNGEST_EVENT_8899",
      INNGEST_SIGNING_KEY: "SECRET_INNGEST_SIGNING_0011",
      STRIPE_SECRET_KEY: "bad_SECRET_STRIPE_KEY_2233",
      STRIPE_WEBHOOK_SECRET: "bad_SECRET_WEBHOOK_4455",
      STRIPE_PRICE_SINGLE: "bad_SECRET_PRICE_SINGLE_6677",
      STRIPE_PRICE_THREE: "bad_SECRET_PRICE_THREE_8899",
      GITHUB_TOKEN: "ghp_SECRET_GITHUB_TOKEN_1122",
      STACKEXCHANGE_KEY: "SECRET_STACKEXCHANGE_3344",
      EXA_API_KEY: "SECRET_EXA_KEY_5566",
    };

    const report = checkEnvironment(secrets);
    const formatted = formatEnvCheckReport(report);
    const serialized = JSON.stringify(report);

    for (const secretValue of Object.values(secrets)) {
      expect(formatted).not.toContain(secretValue);
      expect(serialized).not.toContain(secretValue);
    }

    expect(formatted).toContain("Result: FAIL");
  });
});

describe("parseEnvFileContent", () => {
  it("parses comments, export prefixes, quoted values, and inline comments", () => {
    const parsed = parseEnvFileContent(
      [
        "# comment line",
        "",
        "ANTHROPIC_API_KEY=sk-ant-123 # inline comment",
        'export STRIPE_SECRET_KEY="sk_test_abc"',
        "STRIPE_WEBHOOK_SECRET='whsec_xyz#notcomment'",
        "FETCHER_GITHUB_ENABLED=false",
      ].join("\n")
    );

    expect(parsed).toEqual({
      ANTHROPIC_API_KEY: "sk-ant-123",
      STRIPE_SECRET_KEY: "sk_test_abc",
      STRIPE_WEBHOOK_SECRET: "whsec_xyz#notcomment",
      FETCHER_GITHUB_ENABLED: "false",
    });
  });
});

describe("scripts/check-env.mjs CLI", () => {
  const scriptPath = path.resolve(process.cwd(), "scripts/check-env.mjs");

  it("exits 0 and prints PASS with a valid environment", () => {
    const env = makeValidEnv();
    const stdout = execFileSync(process.execPath, [scriptPath], {
      env: env as NodeJS.ProcessEnv,
      encoding: "utf8",
    });

    expect(stdout).toContain("Result: PASS (0 errors, 0 warnings)");
    expect(stdout).not.toContain(env.ANTHROPIC_API_KEY!);
    expect(stdout).not.toContain(env.STRIPE_SECRET_KEY!);
  });

  it("exits 1 and prints FAIL when required vars are missing", () => {
    let exitCode = 0;
    let stdout = "";
    try {
      execFileSync(process.execPath, [scriptPath], {
        env: {} as NodeJS.ProcessEnv,
        encoding: "utf8",
      });
    } catch (err) {
      const e = err as { status?: number; stdout?: string };
      exitCode = e.status ?? 0;
      stdout = e.stdout ?? "";
    }

    expect(exitCode).toBe(1);
    expect(stdout).toContain("Result: FAIL");
  });

  it("loads .env and .env.local while preserving existing process.env", () => {
    const tmpDir = mkdtempSync(path.join(os.tmpdir(), "pop-check-env-"));
    try {
      const valid = makeValidEnv();
      const dotEnvLines = Object.entries(valid)
        .filter(([k]) => k !== "STRIPE_SECRET_KEY" && k !== "ANTHROPIC_API_KEY")
        .map(([k, v]) => `${k}=${v}`);
      dotEnvLines.push("STRIPE_SECRET_KEY=bad_from_dotenv");
      dotEnvLines.push("ANTHROPIC_API_KEY=bad_from_dotenv");
      writeFileSync(path.join(tmpDir, ".env"), dotEnvLines.join("\n"), "utf8");

      writeFileSync(
        path.join(tmpDir, ".env.local"),
        [
          "STRIPE_SECRET_KEY=sk_test_from_dotenv_local",
          "ANTHROPIC_API_KEY=bad_from_dotenv_local",
        ].join("\n"),
        "utf8"
      );

      const stdout = execFileSync(process.execPath, [scriptPath], {
        cwd: tmpDir,
        env: {
          ANTHROPIC_API_KEY: "sk-ant-from-process-env",
        } as unknown as NodeJS.ProcessEnv,
        encoding: "utf8",
      });

      expect(stdout).toContain("Result: PASS (0 errors, 0 warnings)");
      expect(stdout).not.toContain("sk_test_from_dotenv_local");
      expect(stdout).not.toContain("sk-ant-from-process-env");
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
