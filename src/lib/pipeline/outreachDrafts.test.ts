import { describe, expect, it, vi } from "vitest";
import {
  fetchThreadContext,
  generateDraftsForEvidence,
  type DraftableEvidenceItem,
} from "./outreachDrafts";

function makeEvidence(overrides: Partial<DraftableEvidenceItem> = {}): DraftableEvidenceItem {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    source: "hacker_news",
    canonicalUrl: "https://news.ycombinator.com/item?id=42000123",
    authorHandle: "devops_jane",
    authorPublicLink: null,
    verifiedQuote: "We pay $1,800/mo and still write custom cron scripts to sync invoices.",
    excerptClean: "We pay $1,800/mo and still write custom cron scripts to sync invoices.",
    budgetTier: "active_spend",
    budgetQuote: "We pay $1,800/mo",
    intentType: "seeking_alternative",
    painScore: 5,
    leadRank: 90,
    ...overrides,
  };
}

describe("outreachDrafts", () => {
  it("omits direct_note strictly when authorPublicLink is absent", async () => {
    const mockFetch = vi.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({
            children: [
              {
                author: "bob",
                text: "<p>Try setting up idempotency keys first. Email me at bob@secret.io or call 415-555-0199.</p>",
              },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
    );

    const generator = vi.fn().mockResolvedValue({
      publicReply:
        "Building on the idempotency point already raised, isolating webhook retries into a dead-letter queue usually stops duplicate invoice runs.",
      directNote:
        "Even if the model returns a directNote, it must be dropped without a public link!",
    });

    const drafts = await generateDraftsForEvidence(makeEvidence({ authorPublicLink: null }), {
      productName: "SyncFlow",
      fetchImpl: mockFetch as unknown as typeof fetch,
      generator,
    });

    expect(drafts).toHaveLength(1);
    expect(drafts[0]!.mode).toBe("public_reply");
    expect(drafts[0]!.threadContextSummary).toContain("idempotency keys");
    // PII in thread replies must be scrubbed
    expect(drafts[0]!.threadContextSummary).not.toContain("bob@secret.io");
    expect(drafts[0]!.threadContextSummary).not.toContain("415-555-0199");
    expect(drafts[0]!.wordCount).toBeGreaterThan(10);
  });

  it("generates both public_reply and direct_note when authorPublicLink is an allowed public URL", async () => {
    const mockFetch = vi
      .fn()
      .mockImplementation(
        async () => new Response(JSON.stringify({ children: [] }), { status: 200 })
      );

    const generator = vi.fn().mockResolvedValue({
      publicReply:
        "One clean way to avoid cron drift is emitting webhook events into a durable queue with exponential backoff.",
      directNote:
        "Hi devops_jane, saw your HN note about custom cron scripts for invoice sync. Happy to compare notes — reach out on GitHub (not private@leak.com).",
    });

    const drafts = await generateDraftsForEvidence(
      makeEvidence({ authorPublicLink: "https://github.com/devops_jane" }),
      {
        productName: "SyncFlow",
        tone: "technical_peer",
        fetchImpl: mockFetch as unknown as typeof fetch,
        generator,
      }
    );

    expect(drafts).toHaveLength(2);
    expect(drafts.map((d) => d.mode)).toEqual(["public_reply", "direct_note"]);
    expect(drafts[1]!.tone).toBe("technical_peer");
    expect(drafts[1]!.body).not.toContain("private@leak.com");
  });

  it("enforces domainGuard and never fetches blocked social URLs for thread context", async () => {
    const mockFetch = vi.fn();
    const ctx = await fetchThreadContext(
      {
        source: "exa",
        canonicalUrl: "https://www.reddit.com/r/saas/comments/abc123/test",
      },
      { fetchImpl: mockFetch as unknown as typeof fetch }
    );

    expect(mockFetch).not.toHaveBeenCalled();
    expect(ctx.fetched).toBe(false);
    expect(ctx.replies).toEqual([]);
  });

  it("fetches GitHub GraphQL comments and Stack Exchange answers with PII scrubbing", async () => {
    const mockFetch = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("api.github.com/graphql")) {
        return new Response(
          JSON.stringify({
            data: {
              repository: {
                issue: {
                  comments: {
                    nodes: [
                      {
                        bodyText:
                          "Maintainer said this is enterprise-only. Contact sales@acme.com for quote.",
                      },
                    ],
                  },
                },
              },
            },
          }),
          { status: 200 }
        );
      }
      if (url.includes("api.stackexchange.com")) {
        return new Response(
          JSON.stringify({
            items: [
              {
                body: "<p>Use PgBouncer transaction pooling to fix connection exhaustion.</p>",
                score: 12,
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response("{}", { status: 404 });
    });

    const ghCtx = await fetchThreadContext(
      { source: "github", canonicalUrl: "https://github.com/acme/tool/issues/42" },
      { fetchImpl: mockFetch as unknown as typeof fetch, githubToken: "ghp_test" }
    );
    expect(ghCtx.replyCount).toBe(1);
    expect(ghCtx.summary).toContain("enterprise-only");
    expect(ghCtx.summary).not.toContain("sales@acme.com");

    const seCtx = await fetchThreadContext(
      {
        source: "stack_exchange",
        canonicalUrl: "https://stackoverflow.com/questions/789012/pg-pool",
      },
      { fetchImpl: mockFetch as unknown as typeof fetch }
    );
    expect(seCtx.replyCount).toBe(1);
    expect(seCtx.summary).toContain("PgBouncer");
  });
});
