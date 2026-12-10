import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_CLAUDE_MODEL, getClaudeModel } from "../model";

const originalModelEnv = process.env.ANTHROPIC_MODEL;

afterEach(() => {
  if (originalModelEnv === undefined) {
    delete process.env.ANTHROPIC_MODEL;
  } else {
    process.env.ANTHROPIC_MODEL = originalModelEnv;
  }
});

describe("getClaudeModel", () => {
  it("defaults to claude-haiku-5-5 when ANTHROPIC_MODEL is unset or blank", () => {
    delete process.env.ANTHROPIC_MODEL;
    expect(DEFAULT_CLAUDE_MODEL).toBe("claude-haiku-5-5");
    expect(getClaudeModel()).toBe("claude-haiku-5-5");
    expect(getClaudeModel({ ANTHROPIC_MODEL: "   " })).toBe("claude-haiku-5-5");
  });

  it("uses ANTHROPIC_MODEL from passed env or process.env when set", () => {
    process.env.ANTHROPIC_MODEL = "claude-sonnet-5-5";
    expect(getClaudeModel()).toBe("claude-sonnet-5-5");
    expect(getClaudeModel({ ANTHROPIC_MODEL: "  claude-opus-5-5  " })).toBe(
      "claude-opus-5-5"
    );
  });
});
