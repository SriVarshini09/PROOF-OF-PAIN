import { describe, expect, it } from "vitest";
import {
  assertAllowedSourceUrl,
  BlockedDomainError,
  isAllowedPublicVenue,
  isBlockedDomain,
} from "./domainGuard";

describe("domainGuard", () => {
  it("blocks primary social domains and subdomains", () => {
    const blocked = [
      "https://reddit.com/r/saas/comments/abc",
      "https://www.reddit.com/r/devops",
      "https://old.reddit.com/r/programming",
      "https://np.reddit.com/r/startups",
      "https://redd.it/xyz123",
      "https://linkedin.com/posts/founder-123",
      "https://www.linkedin.com/in/someone",
      "https://lnkd.in/abc",
      "https://x.com/founder/status/12345",
      "https://mobile.x.com/founder/status/12345",
      "https://twitter.com/founder/status/12345",
      "https://api.twitter.com/2/tweets",
      "https://t.co/shortlink",
    ];

    for (const url of blocked) {
      expect(isBlockedDomain(url), `expected ${url} to be blocked`).toBe(true);
      expect(() => assertAllowedSourceUrl(url, "request")).toThrow(BlockedDomainError);
      expect(() => assertAllowedSourceUrl(url, "ingestion")).toThrow(BlockedDomainError);
    }
  });

  it("blocks known social mirror and proxy domains", () => {
    const proxies = [
      "https://nitter.net/founder/status/1",
      "https://nitter.poast.org/founder",
      "https://nitter.custom-instance.org/founder",
      "https://xcancel.com/founder/status/1",
      "https://fxtwitter.com/founder/status/1",
      "https://vxtwitter.com/founder/status/1",
      "https://fixupx.com/founder/status/1",
      "https://libreddit.kavin.rocks/r/saas",
      "https://libreddit.example.org/r/saas",
      "https://redlib.catsarch.com/r/devops",
      "https://redlib-eu.example.com/r/devops",
      "https://teddit.net/r/startups",
      "https://safereddit.com/r/startups",
      "https://reveddit.com/v/saas",
      "https://pullpush.io/reddit/search",
    ];

    for (const url of proxies) {
      expect(isBlockedDomain(url), `expected proxy ${url} to be blocked`).toBe(true);
    }
  });

  it("blocks social URLs wrapped inside proxy paths or query params", () => {
    const wrapped = [
      "https://r.jina.ai/https://www.reddit.com/r/saas/comments/123",
      "https://web.archive.org/web/20261101/https://x.com/founder/status/99",
      "https://proxy.example.com/fetch?url=https://www.linkedin.com/posts/abc",
      "https://r.jina.ai/reddit.com/r/devops",
    ];

    for (const url of wrapped) {
      expect(isBlockedDomain(url), `expected wrapped ${url} to be blocked`).toBe(true);
    }
  });

  it("allows permitted public non-social buyer venues", () => {
    const allowed = [
      "https://news.ycombinator.com/item?id=42000001",
      "https://github.com/vercel/next.js/issues/12345",
      "https://stackoverflow.com/questions/78901234/postgres-pooling",
      "https://dba.stackexchange.com/questions/123/pgvector-index",
      "https://dev.to/author/migrating-off-legacy-ci",
      "https://lobste.rs/s/abc123/observability",
      "https://www.indiehackers.com/post/switching-billing",
      "https://www.producthunt.com/posts/cool-tool",
      "https://community.cloudflare.com/t/workers-limits/123",
      "https://discuss.hashicorp.com/t/terraform-state/456",
      "https://apps.shopify.com/some-app/reviews",
    ];

    for (const url of allowed) {
      expect(isBlockedDomain(url), `expected ${url} not to be blocked`).toBe(false);
      expect(isAllowedPublicVenue(url), `expected ${url} to be an allowed venue`).toBe(true);
      expect(() => assertAllowedSourceUrl(url, "ingestion")).not.toThrow();
    }
  });

  it("distinguishes general non-blocked websites from curated public venues", () => {
    expect(isBlockedDomain("https://stripe.com/pricing")).toBe(false);
    expect(isAllowedPublicVenue("https://stripe.com/pricing")).toBe(false);
  });
});
