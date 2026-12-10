import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getAllFetchers,
  getEnabledFetchers,
  githubFetcher,
  hnFetcher,
  isFetcherEnabled,
  MAX_CANDIDATE_TEXT_LENGTH,
  stackExchangeFetcher,
  trimCandidateText,
  webSearchFetcher,
  type Fetcher,
  type Source,
} from "../index";

function makeStubFetcher(source: Source, isEnabled: boolean): Fetcher {
  return {
    source,
    enabled: () => isEnabled,
    search: async () => [],
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("isFetcherEnabled", () => {
  it("defaults to true when env var is unset", () => {
    expect(isFetcherEnabled("hn", {})).toBe(true);
    expect(isFetcherEnabled("github", {})).toBe(true);
    expect(isFetcherEnabled("stackexchange", {})).toBe(true);
    expect(isFetcherEnabled("web", {})).toBe(true);
  });

  it("returns false only when explicitly set to false or 0 (case-insensitive)", () => {
    expect(isFetcherEnabled("hn", { FETCHER_HN_ENABLED: "false" })).toBe(false);
    expect(isFetcherEnabled("hn", { FETCHER_HN_ENABLED: "FALSE" })).toBe(false);
    expect(isFetcherEnabled("hn", { FETCHER_HN_ENABLED: " False " })).toBe(false);
    expect(isFetcherEnabled("github", { FETCHER_GITHUB_ENABLED: "0" })).toBe(false);
    expect(
      isFetcherEnabled("stackexchange", {
        FETCHER_STACKEXCHANGE_ENABLED: " 0 ",
      })
    ).toBe(false);
    expect(isFetcherEnabled("web", { FETCHER_WEB_ENABLED: "false" })).toBe(false);
  });

  it("returns true for true, 1, or empty string", () => {
    expect(isFetcherEnabled("hn", { FETCHER_HN_ENABLED: "true" })).toBe(true);
    expect(isFetcherEnabled("hn", { FETCHER_HN_ENABLED: "1" })).toBe(true);
    expect(isFetcherEnabled("hn", { FETCHER_HN_ENABLED: "" })).toBe(true);
  });
});

describe("trimCandidateText", () => {
  it("trims leading and trailing whitespace", () => {
    expect(trimCandidateText("  hello world \n\t ")).toBe("hello world");
  });

  it("caps text at 2000 characters after trimming", () => {
    const longText = `   ${"a".repeat(2500)}   `;
    const result = trimCandidateText(longText);
    expect(result.length).toBe(MAX_CANDIDATE_TEXT_LENGTH);
    expect(result).toBe("a".repeat(2000));
  });

  it("keeps text at or under 2000 characters unchanged after trimming", () => {
    const exact = "b".repeat(2000);
    expect(trimCandidateText(exact)).toBe(exact);
  });
});

describe("fetcher registry helpers", () => {
  it("registers all four real fetchers by default", () => {
    const all = getAllFetchers();
    expect(all).toEqual([
      hnFetcher,
      githubFetcher,
      stackExchangeFetcher,
      webSearchFetcher,
    ]);
    expect(all.map((f) => f.source)).toEqual([
      "hn",
      "github",
      "stackexchange",
      "web",
    ]);
  });

  it("respects FETCHER_<SOURCE>_ENABLED toggles on the default registry", () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    vi.stubEnv("GITHUB_TOKEN", "test-gh-token");
    vi.stubEnv("FETCHER_HN_ENABLED", "true");
    vi.stubEnv("FETCHER_GITHUB_ENABLED", "false");
    vi.stubEnv("FETCHER_STACKEXCHANGE_ENABLED", "0");
    vi.stubEnv("FETCHER_WEB_ENABLED", "true");

    expect(getEnabledFetchers().map((f) => f.source)).toEqual(["hn", "web"]);

    vi.stubEnv("FETCHER_HN_ENABLED", "0");
    vi.stubEnv("FETCHER_GITHUB_ENABLED", "1");
    vi.stubEnv("FETCHER_STACKEXCHANGE_ENABLED", "true");
    vi.stubEnv("FETCHER_WEB_ENABLED", "FALSE");

    expect(getEnabledFetchers().map((f) => f.source)).toEqual([
      "github",
      "stackexchange",
    ]);

    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("FETCHER_WEB_ENABLED", "true");
    expect(getEnabledFetchers().map((f) => f.source)).toEqual([
      "github",
      "stackexchange",
    ]);
  });

  it("returns all fetchers from a provided registry without mutating it", () => {
    const registry = [
      makeStubFetcher("hn", true),
      makeStubFetcher("github", false),
    ];
    const all = getAllFetchers(registry);
    expect(all.map((f) => f.source)).toEqual(["hn", "github"]);
    expect(all).not.toBe(registry);
  });

  it("filters out disabled fetchers in getEnabledFetchers", () => {
    const registry = [
      makeStubFetcher("hn", true),
      makeStubFetcher("github", false),
      makeStubFetcher("stackexchange", true),
      makeStubFetcher("web", false),
    ];
    const enabled = getEnabledFetchers(registry);
    expect(enabled.map((f) => f.source)).toEqual(["hn", "stackexchange"]);
  });
});
