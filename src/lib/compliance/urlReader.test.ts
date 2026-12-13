import { describe, expect, it, vi } from "vitest";
import { BlockedDomainError } from "./domainGuard";
import {
  assertSafeResolvedUrl,
  isBlockedIpAddress,
  readUrlSafely,
  SsrfBlockedError,
  validateSafeUrlSyntax,
} from "./urlReader";

const publicDnsLookup = async () => [{ address: "93.184.216.34", family: 4 }];

describe("urlReader SSRF protection & fallback", () => {
  it("blocks private, loopback, link-local, metadata IPv4 and IPv6 ranges", () => {
    const blockedIps = [
      "127.0.0.1",
      "127.255.255.254",
      "10.0.0.1",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "0.0.0.0",
      "224.0.0.1",
      "::1",
      "::",
      "fc00::1",
      "fd12:3456::1",
      "fe80::1",
      "ff02::1",
      "::ffff:127.0.0.1",
      "::ffff:169.254.169.254",
    ];

    for (const ip of blockedIps) {
      expect(isBlockedIpAddress(ip), `expected IP ${ip} to be blocked`).toBe(true);
    }

    expect(isBlockedIpAddress("93.184.216.34")).toBe(false);
    expect(isBlockedIpAddress("2606:2800:220:1:248:1893:25c8:1946")).toBe(false);
  });

  it("blocks non-http(s) protocols, credentials, localhost, and blocked social domains", () => {
    expect(() => validateSafeUrlSyntax("file:///etc/passwd")).toThrow(SsrfBlockedError);
    expect(() => validateSafeUrlSyntax("ftp://example.com/file")).toThrow(SsrfBlockedError);
    expect(() => validateSafeUrlSyntax("javascript:alert(1)")).toThrow(SsrfBlockedError);
    expect(() => validateSafeUrlSyntax("https://user:pass@example.com")).toThrow(SsrfBlockedError);
    expect(() => validateSafeUrlSyntax("http://localhost:3000")).toThrow(SsrfBlockedError);
    expect(() =>
      validateSafeUrlSyntax("http://metadata.google.internal/computeMetadata/v1/")
    ).toThrow(SsrfBlockedError);
    expect(() => validateSafeUrlSyntax("http://169.254.169.254/latest/meta-data/")).toThrow(
      SsrfBlockedError
    );
    expect(() => validateSafeUrlSyntax("https://www.reddit.com/r/saas")).toThrow(
      BlockedDomainError
    );
  });

  it("blocks DNS rebinding to private IPs", async () => {
    await expect(
      assertSafeResolvedUrl("https://rebind.example.com", async () => [
        { address: "10.0.0.5", family: 4 },
      ])
    ).rejects.toThrow(SsrfBlockedError);
  });

  it("blocks redirects to internal hosts or blocked social domains", async () => {
    const redirectToInternal = vi.fn(
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: "http://169.254.169.254/latest/meta-data/" },
        })
    );

    await expect(
      readUrlSafely("https://example.com/start", {
        fetchImpl: redirectToInternal as unknown as typeof fetch,
        dnsLookup: publicDnsLookup,
      })
    ).rejects.toThrow(SsrfBlockedError);

    const redirectToSocial = vi.fn(
      async () =>
        new Response(null, {
          status: 301,
          headers: { location: "https://old.reddit.com/r/saas" },
        })
    );

    await expect(
      readUrlSafely("https://example.com/social", {
        fetchImpl: redirectToSocial as unknown as typeof fetch,
        dnsLookup: publicDnsLookup,
      })
    ).rejects.toThrow(BlockedDomainError);
  });

  it("extracts readable markdown natively when >=300 chars without calling fallback", async () => {
    const bodyParagraph =
      "Proof of Pain helps B2B SaaS and DevTools founders verify commercial buyer demand from public non-social venues with verbatim quote verification, budget-proof scoring, and deterministic Go/Maybe/Rethink verdicts. ".repeat(
        4
      );
    const html = `<!doctype html><html><head><title>Acme DevTool</title></head><body><article><h1>Acme DevTool</h1><p>${bodyParagraph}</p></article></body></html>`;

    const fallbackRead = vi.fn();
    const fetchMock = vi.fn(async () => new Response(html, { status: 200 }));

    const result = await readUrlSafely("https://acme-devtool.example.com", {
      fetchImpl: fetchMock as unknown as typeof fetch,
      dnsLookup: publicDnsLookup,
      fallbackReader: { read: fallbackRead },
    });

    expect(result.usedFallback).toBe(false);
    expect(result.provider).toBe("native");
    expect(result.markdown.length).toBeGreaterThanOrEqual(300);
    expect(fallbackRead).not.toHaveBeenCalled();
  });

  it("triggers conditional Firecrawl/Jina fallback when readable output is <300 chars", async () => {
    const spaShellHtml = `<!doctype html><html><head><title>SPA App</title></head><body><div id="root">Loading...</div></body></html>`;
    const fetchMock = vi.fn(async () => new Response(spaShellHtml, { status: 200 }));
    const fallbackMarkdown =
      "# SPA Product\n\n" +
      "Full rendered documentation and pricing details extracted cleanly by fallback reader for React/Framer SPAs. ".repeat(
        5
      );
    const fallbackRead = vi.fn(async () => ({
      markdown: fallbackMarkdown,
      title: "SPA Product",
      provider: "firecrawl" as const,
    }));

    const result = await readUrlSafely("https://spa-app.example.com", {
      fetchImpl: fetchMock as unknown as typeof fetch,
      dnsLookup: publicDnsLookup,
      fallbackReader: { read: fallbackRead },
    });

    expect(fallbackRead).toHaveBeenCalledWith("https://spa-app.example.com/");
    expect(result.usedFallback).toBe(true);
    expect(result.provider).toBe("firecrawl");
    expect(result.markdown.length).toBeGreaterThanOrEqual(300);
  });
});
