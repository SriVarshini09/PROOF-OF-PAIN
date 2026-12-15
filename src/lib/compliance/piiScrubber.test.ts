import { describe, expect, it } from "vitest";
import { containsPii, scrubPii } from "./piiScrubber";

describe("piiScrubber", () => {
  it("redacts emails, phone numbers, SSNs, IPv4 addresses, and API tokens", () => {
    const raw = [
      "Reach me at alice.smith+ops@acme-corp.io or call +1 (415) 555-0199.",
      "Backup office line: 212-555-0144. SSN 123-45-6789.",
      "Node IP was 203.0.113.42 and token sk-proj-abcdefghijklmnop123456 leaked.",
      "Also saw ghp_1234567890abcdefghij1234567890 and Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.",
    ].join(" ");

    const result = scrubPii(raw);

    expect(result.cleanText).not.toContain("alice.smith+ops@acme-corp.io");
    expect(result.cleanText).not.toContain("415");
    expect(result.cleanText).not.toContain("212-555-0144");
    expect(result.cleanText).not.toContain("123-45-6789");
    expect(result.cleanText).not.toContain("203.0.113.42");
    expect(result.cleanText).not.toContain("sk-proj-abcdefghijklmnop123456");
    expect(result.cleanText).not.toContain("ghp_1234567890abcdefghij1234567890");
    expect(result.cleanText).not.toContain("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9");

    expect(result.cleanText).toContain("[REDACTED_EMAIL]");
    expect(result.cleanText).toContain("[REDACTED_PHONE]");
    expect(result.cleanText).toContain("[REDACTED_SSN]");
    expect(result.cleanText).toContain("[REDACTED_IP]");
    expect(result.cleanText).toContain("[REDACTED_TOKEN]");
    expect(result.redactionsCount).toBeGreaterThanOrEqual(8);
    expect(containsPii(result.cleanText)).toBe(false);
  });

  it("preserves clean buyer-intent quotes with dollar amounts and technical versions", () => {
    const clean =
      "We pay $1,200/mo for Datadog APM on Postgres 16.4 and our CI builds still take 18 minutes.";
    const result = scrubPii(clean);
    expect(result.cleanText).toBe(clean);
    expect(result.redactionsCount).toBe(0);
    expect(containsPii(clean)).toBe(false);
  });
});
