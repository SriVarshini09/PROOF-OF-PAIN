import { describe, expect, it } from "vitest";
import type { Candidate } from "@/lib/fetchers/types";
import {
  dedupeAndCapCandidates,
  resolveEffectiveProductText,
  selectLiveSearchPhrases,
} from "@/lib/live-check";

describe("selectLiveSearchPhrases", () => {
  it("dedupes case-insensitively and caps at maxPhrases", () => {
    const phrases = selectLiveSearchPhrases(
      [
        { searchPhrases: ["WhatsApp orders", "whatsapp orders", "lost orders", "bakery chat"] },
        { searchPhrases: ["manual spreadsheet", "missed pickup", "order inbox", "extra phrase"] },
      ],
      5
    );
    expect(phrases).toEqual([
      "WhatsApp orders",
      "lost orders",
      "bakery chat",
      "manual spreadsheet",
      "missed pickup",
    ]);
  });
});

describe("dedupeAndCapCandidates", () => {
  it("dedupes by url and caps count", () => {
    const make = (url: string): Candidate => ({
      source: "hn",
      url,
      authorName: null,
      authorProfileUrl: null,
      postedAt: null,
      title: null,
      text: "sample",
    });
    const out = dedupeAndCapCandidates([make("https://a.com"), make("https://a.com"), make("https://b.com"), make("https://c.com")], 2);
    expect(out.map((c) => c.url)).toEqual(["https://a.com", "https://b.com"]);
  });
});

describe("resolveEffectiveProductText", () => {
  it("falls back to website text when user only gave a URL", () => {
    const text = resolveEffectiveProductText({
      productText: "",
      productUrl: "https://orderbook.app",
      websiteText: "Simple WhatsApp order inbox for local bakeries.",
    });
    expect(text).toContain("https://orderbook.app");
    expect(text).toContain("Simple WhatsApp order inbox");
  });
});
