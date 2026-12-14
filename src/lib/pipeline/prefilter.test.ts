import { describe, expect, it } from "vitest";
import type { RawCandidate } from "@/lib/connectors/types";
import {
  MAX_PREFILTER_CANDIDATES,
  computeCosineSimilarity,
  runPrefilterPipeline,
} from "./prefilter";

const NOW = new Date("2026-12-13T12:00:00Z");

function makeCandidate(overrides: Partial<RawCandidate> = {}): RawCandidate {
  const id = overrides.url ?? "https://news.ycombinator.com/item?id=1001";
  return {
    source: "hacker_news",
    url: id,
    canonicalUrl: id,
    title: "Paying $500/mo for broken log ingestion",
    excerpt:
      "We are paying $500/mo for our current logging vendor and still losing production alerts every week. Looking for an alternative.",
    authorHandle: "sre_lead",
    authorPublicLink: "https://news.ycombinator.com/user?id=sre_lead",
    publishedAt: "2026-12-01T10:00:00Z",
    problemStatementId: null,
    isReplyFriendlyThread: true,
    isLockedOrArchivedThread: false,
    engagementScore: 25,
    ...overrides,
  };
}

describe("7-stage prefilter pipeline", () => {
  it("enforces all 7 stages: canonical dedupe, domain blocklist, 90d cutoff, SEO/bot filter, PII scrub, cosine dedupe, and cap 80", async () => {
    const candidates: RawCandidate[] = [
      // Duplicate canonical URLs (Stage 1)
      makeCandidate({
        url: "https://news.ycombinator.com/item?id=1&utm_source=abc",
        canonicalUrl: "https://news.ycombinator.com/item?id=1&utm_source=abc",
        engagementScore: 5,
      }),
      makeCandidate({
        url: "https://news.ycombinator.com/item?id=1#comment",
        canonicalUrl: "https://news.ycombinator.com/item?id=1#comment",
        engagementScore: 30,
      }),
      // Blocked social domain (Stage 2)
      makeCandidate({
        url: "https://www.reddit.com/r/saas/comments/xyz",
        canonicalUrl: "https://www.reddit.com/r/saas/comments/xyz",
      }),
      // Older than 90 days (Stage 3)
      makeCandidate({
        url: "https://news.ycombinator.com/item?id=old",
        canonicalUrl: "https://news.ycombinator.com/item?id=old",
        publishedAt: "2026-01-15T00:00:00Z",
      }),
      // SEO listicle title (Stage 4)
      makeCandidate({
        url: "https://blog.example.com/top-10-best-logging-tools",
        canonicalUrl: "https://blog.example.com/top-10-best-logging-tools",
        title: "Top 10 Best Logging Tools in 2026",
      }),
      // Bot author (Stage 4)
      makeCandidate({
        url: "https://github.com/org/repo/issues/55",
        canonicalUrl: "https://github.com/org/repo/issues/55",
        authorHandle: "dependabot[bot]",
      }),
      // Contains PII (Stage 5)
      makeCandidate({
        url: "https://github.com/org/repo/issues/99",
        canonicalUrl: "https://github.com/org/repo/issues/99",
        title: "Need alternative to legacy CRM billing",
        excerpt:
          "Email me at founder@acme.io or call 415-555-0199 — we pay $900/mo and our billing webhook breaks every Friday.",
      }),
      // Near-duplicate text of item #1 (Stage 6)
      makeCandidate({
        url: "https://dev.to/user/duplicate-post",
        canonicalUrl: "https://dev.to/user/duplicate-post",
        title: "Paying $500/mo for broken log ingestion",
        excerpt:
          "We are paying $500/mo for our current logging vendor and still losing production alerts every week. Looking for an alternative!",
        engagementScore: 2,
      }),
    ];

    const result = await runPrefilterPipeline(candidates, { now: NOW });

    expect(result.stats.inputCount).toBe(8);
    expect(result.stats.afterCanonicalDedupe).toBe(7);
    expect(result.stats.afterDomainBlocklist).toBe(6);
    expect(result.stats.afterAgeCutoff).toBe(5);
    expect(result.stats.afterSeoAndBotFilter).toBe(3);
    expect(result.stats.afterSemanticDedupe).toBe(2);
    expect(result.candidates).toHaveLength(2);

    const piiItem = result.candidates.find((c) => c.canonicalUrl.includes("/issues/99"));
    expect(piiItem).toBeDefined();
    expect(piiItem?.excerptClean).toContain("[REDACTED_EMAIL]");
    expect(piiItem?.excerptClean).toContain("[REDACTED_PHONE]");
    expect(piiItem?.excerptClean).not.toContain("founder@acme.io");
  });

  it("persists 1536-dim embeddings when OpenAI embedder is provided and caps at 80 candidates", async () => {
    const many: RawCandidate[] = Array.from({ length: 95 }, (_, idx) =>
      makeCandidate({
        url: `https://github.com/acme/repo/issues/${idx + 1}`,
        canonicalUrl: `https://github.com/acme/repo/issues/${idx + 1}`,
        title: `Unique workflow bottleneck #${idx + 1}`,
        excerpt: `Team ${idx + 1} is migrating off vendor-${idx + 1} because paying $${(idx + 1) * 10}/mo for manual scripts is unsustainable.`,
        engagementScore: idx,
      })
    );

    const mockEmbedder = async (texts: string[]) =>
      texts.map((_, i) => {
        const vec = new Array<number>(1536).fill(0);
        vec[i % 1536] = 1;
        return vec;
      });

    const result = await runPrefilterPipeline(many, {
      now: NOW,
      embedder: mockEmbedder,
    });

    expect(result.stats.usedOpenAiEmbeddings).toBe(true);
    expect(result.candidates).toHaveLength(MAX_PREFILTER_CANDIDATES);
    expect(result.candidates[0]?.embedding).toHaveLength(1536);
  });

  it("computes exact cosine similarity", () => {
    expect(computeCosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1);
    expect(computeCosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0);
  });
});
