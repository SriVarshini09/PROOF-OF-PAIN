import { describe, expect, it } from "vitest";
import { getServiceReadiness, parseEnv } from "./env";

describe("env contract", () => {
  it("parses cleanly with empty or missing third-party secrets", () => {
    const parsed = parseEnv({
      NODE_ENV: "test",
      NEXT_PUBLIC_SUPABASE_URL: "",
      ANTHROPIC_API_KEY: "",
      EXA_API_KEY: undefined,
    });

    expect(parsed.NODE_ENV).toBe("test");
    expect(parsed.NEXT_PUBLIC_SUPABASE_URL).toBeUndefined();
    expect(parsed.ANTHROPIC_API_KEY).toBeUndefined();

    const readiness = getServiceReadiness(parsed);
    expect(readiness.supabase).toBe(false);
    expect(readiness.anthropic).toBe(false);
    expect(readiness.exa).toBe(false);
  });
});
