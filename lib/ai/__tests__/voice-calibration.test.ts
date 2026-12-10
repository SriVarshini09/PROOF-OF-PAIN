import { describe, expect, it } from "vitest";
import {
  buildDraftsUserPrompt,
  MAX_VOICE_SAMPLE_LENGTH,
  normalizeVoiceSample,
} from "@/lib/ai/drafts";

describe("Founder Voice Calibration", () => {
  it("normalizes and caps voice samples", () => {
    expect(normalizeVoiceSample("   ")).toBeNull();
    expect(normalizeVoiceSample("  Hey — quick note  ")).toBe("Hey — quick note");
    const longText = "a".repeat(1200);
    expect(normalizeVoiceSample(longText)?.length).toBe(MAX_VOICE_SAMPLE_LENGTH);
  });

  it("injects founder_voice_sample block when provided", () => {
    const prompt = buildDraftsUserPrompt(
      "Order tracker",
      [
        {
          id: "r1",
          authorName: "marta",
          companyName: null,
          source: "hn",
          quote: "Lost orders in chat",
          title: null,
          reason: null,
        },
      ],
      "Hey there — short and direct tone."
    );
    expect(prompt).toContain("<founder_voice_sample>");
    expect(prompt).toContain("Hey there — short and direct tone.");
  });
});
