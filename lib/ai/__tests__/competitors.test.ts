import { describe, expect, it } from "vitest";
import { buildProblemPrompt, normalizeCompetitors } from "@/lib/ai/problems";

describe("normalizeCompetitors", () => {
  it("parses comma-separated strings, trims, dedupes case-insensitively, and caps at 3", () => {
    expect(
      normalizeCompetitors(" Jira , notion, jira, Linear, Asana ")
    ).toEqual(["Jira", "notion", "Linear"]);
  });

  it("accepts arrays and drops empty items", () => {
    expect(normalizeCompetitors(["", "  Slack ", "Teams", "slack"])).toEqual([
      "Slack",
      "Teams",
    ]);
  });

  it("returns empty array for null or empty input", () => {
    expect(normalizeCompetitors(null)).toEqual([]);
    expect(normalizeCompetitors("   ")).toEqual([]);
  });
});

describe("buildProblemPrompt with competitors", () => {
  it("includes competitor-switch guidance when competitors are provided", () => {
    const prompt = buildProblemPrompt({
      productText: "A fast issue tracker for small teams.",
      competitors: ["Jira", "Linear"],
    });

    expect(prompt).toContain("Competitors customers already use: Jira, Linear");
    expect(prompt).toContain("switching from <tool>");
  });

  it("omits competitor section when none are provided", () => {
    const prompt = buildProblemPrompt({
      productText: "A fast issue tracker for small teams.",
    });

    expect(prompt).not.toContain("Competitors customers already use:");
  });
});
