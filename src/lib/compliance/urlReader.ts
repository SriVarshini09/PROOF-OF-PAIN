import dns from "node:dns/promises";
import net from "node:net";
import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import TurndownService from "turndown";
import { assertAllowedSourceUrl } from "./domainGuard";

export const DEFAULT_MIN_READABLE_CHARS = 300;
export const DEFAULT_MAX_REDIRECTS = 5;
export const DEFAULT_FETCH_TIMEOUT_MS = 10_000;

export class SsrfBlockedError extends Error {
  public readonly target: string;

  constructor(target: string, reason: string) {
    super(`SSRF protection blocked "${target}": ${reason}`);
    this.name = "SsrfBlockedError";
    this.target = target;
  }
}

export interface FallbackReadResult {
  markdown: string;
  title?: string | null;
  provider: "firecrawl" | "jina" | "custom";
}

export interface FallbackReader {
  read(url: string): Promise<FallbackReadResult | null>;
}

export interface DnsLookupRecord {
  address: string;
  family: number;
}

export type DnsLookupFn = (hostname: string) => Promise<DnsLookupRecord[]>;

export interface SafeUrlReadOptions {
  minReadableChars?: number;
  maxRedirects?: number;
  timeoutMs?: number;
  fallbackReader?: FallbackReader;
  fetchImpl?: typeof fetch;
  dnsLookup?: DnsLookupFn;
}

export interface SafeUrlReadResult {
  url: string;
  finalUrl: string;
  title: string | null;
  markdown: string;
  usedFallback: boolean;
  provider: "native" | "firecrawl" | "jina" | "custom";
}

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
]);

function parseIpv4ToUint32(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) {
    return null;
  }

  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null;
    }
    const octet = Number(part);
    if (octet < 0 || octet > 255) {
      return null;
    }
    value = (value << 8) | octet;
  }

  return value >>> 0;
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const num = parseIpv4ToUint32(ip);
  if (num === null) {
    return true;
  }

  const inRange = (startIp: string, prefixBits: number): boolean => {
    const start = parseIpv4ToUint32(startIp)!;
    const mask = prefixBits === 0 ? 0 : (~0 << (32 - prefixBits)) >>> 0;
    return (num & mask) === (start & mask);
  };

  return (
    inRange("0.0.0.0", 8) || // Current network
    inRange("10.0.0.0", 8) || // RFC 1918 private
    inRange("100.64.0.0", 10) || // CGNAT RFC 6598
    inRange("127.0.0.0", 8) || // Loopback
    inRange("169.254.0.0", 16) || // Link-local & cloud IMDS (169.254.169.254)
    inRange("172.16.0.0", 12) || // RFC 1918 private
    inRange("192.0.0.0", 24) || // IETF protocol assignments
    inRange("192.0.2.0", 24) || // TEST-NET-1
    inRange("192.168.0.0", 16) || // RFC 1918 private
    inRange("198.18.0.0", 15) || // Benchmarking
    inRange("198.51.100.0", 24) || // TEST-NET-2
    inRange("203.0.113.0", 24) || // TEST-NET-3
    inRange("224.0.0.0", 4) || // Multicast
    inRange("240.0.0.0", 4) // Reserved & broadcast
  );
}

function expandIpv6Hextets(rawIp: string): number[] | null {
  const zoneStripped = rawIp.split("%")[0]?.toLowerCase() ?? "";
  let ip = zoneStripped;

  // Handle embedded IPv4 suffix like ::ffff:127.0.0.1
  const lastColon = ip.lastIndexOf(":");
  if (lastColon !== -1 && ip.slice(lastColon + 1).includes(".")) {
    const ipv4Part = ip.slice(lastColon + 1);
    const ipv4Num = parseIpv4ToUint32(ipv4Part);
    if (ipv4Num === null) {
      return null;
    }
    const hi = ((ipv4Num >>> 16) & 0xffff).toString(16);
    const lo = (ipv4Num & 0xffff).toString(16);
    ip = `${ip.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const halves = ip.split("::");
  if (halves.length > 2) {
    return null;
  }

  const left = halves[0] ? halves[0].split(":").filter(Boolean) : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":").filter(Boolean) : [];

  const missing = 8 - (left.length + right.length);
  if (halves.length === 1 && missing !== 0) {
    return null;
  }
  if (halves.length === 2 && missing < 1) {
    return null;
  }

  const groups = [...left, ...Array<string>(missing).fill("0"), ...right];
  if (groups.length !== 8) {
    return null;
  }

  const hextets: number[] = [];
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) {
      return null;
    }
    hextets.push(Number.parseInt(group, 16));
  }

  return hextets;
}

function isPrivateOrReservedIpv6(ip: string): boolean {
  const h = expandIpv6Hextets(ip);
  if (!h) {
    return true;
  }

  const h0 = h[0] ?? 0;
  const h1 = h[1] ?? 0;
  const h2 = h[2] ?? 0;
  const h3 = h[3] ?? 0;
  const h4 = h[4] ?? 0;
  const h5 = h[5] ?? 0;
  const h6 = h[6] ?? 0;
  const h7 = h[7] ?? 0;

  // :: (unspecified) and ::1 (loopback)
  const firstSevenZero =
    h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0 && h6 === 0;
  if (firstSevenZero && (h7 === 0 || h7 === 1)) {
    return true;
  }

  // IPv4-mapped ::ffff:0:0/96
  if (h0 === 0 && h1 === 0 && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0xffff) {
    const mappedIpv4 = `${(h6 >>> 8) & 0xff}.${h6 & 0xff}.${(h7 >>> 8) & 0xff}.${h7 & 0xff}`;
    return isPrivateOrReservedIpv4(mappedIpv4);
  }

  // NAT64 64:ff9b::/96
  if (h0 === 0x0064 && h1 === 0xff9b && h2 === 0 && h3 === 0 && h4 === 0 && h5 === 0) {
    const embeddedIpv4 = `${(h6 >>> 8) & 0xff}.${h6 & 0xff}.${(h7 >>> 8) & 0xff}.${h7 & 0xff}`;
    return isPrivateOrReservedIpv4(embeddedIpv4);
  }

  // Unique local fc00::/7
  if ((h0 & 0xfe00) === 0xfc00) {
    return true;
  }

  // Link-local fe80::/10
  if ((h0 & 0xffc0) === 0xfe80) {
    return true;
  }

  // Multicast ff00::/8
  if ((h0 & 0xff00) === 0xff00) {
    return true;
  }

  return false;
}

export function isBlockedIpAddress(ip: string): boolean {
  const cleaned = ip.replace(/^\[|\]$/g, "").trim();
  const family = net.isIP(cleaned);
  if (family === 4) {
    return isPrivateOrReservedIpv4(cleaned);
  }
  if (family === 6) {
    return isPrivateOrReservedIpv6(cleaned);
  }
  return true;
}

export function validateSafeUrlSyntax(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new SsrfBlockedError(rawUrl, "invalid URL syntax");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SsrfBlockedError(rawUrl, `disallowed protocol "${parsed.protocol}"`);
  }

  if (parsed.username || parsed.password) {
    throw new SsrfBlockedError(rawUrl, "URL credentials are not permitted");
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  const unbracketed = host.replace(/^\[|\]$/g, "");

  if (
    BLOCKED_HOSTNAMES.has(unbracketed) ||
    unbracketed.endsWith(".localhost") ||
    unbracketed.endsWith(".local") ||
    unbracketed.endsWith(".internal")
  ) {
    throw new SsrfBlockedError(rawUrl, `disallowed internal hostname "${host}"`);
  }

  if (net.isIP(unbracketed) !== 0 && isBlockedIpAddress(unbracketed)) {
    throw new SsrfBlockedError(rawUrl, `disallowed private or reserved IP "${unbracketed}"`);
  }

  // Enforce social/proxy blocklist at request layer
  assertAllowedSourceUrl(parsed.toString(), "request");

  return parsed;
}

async function defaultDnsLookup(hostname: string): Promise<DnsLookupRecord[]> {
  return dns.lookup(hostname, { all: true, verbatim: true });
}

export async function assertSafeResolvedUrl(
  rawUrl: string,
  dnsLookup: DnsLookupFn = defaultDnsLookup
): Promise<URL> {
  const parsed = validateSafeUrlSyntax(rawUrl);
  const unbracketed = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");

  if (net.isIP(unbracketed) === 0) {
    const records = await dnsLookup(unbracketed);
    if (!records || records.length === 0) {
      throw new SsrfBlockedError(rawUrl, `DNS resolution returned no records for "${unbracketed}"`);
    }
    for (const record of records) {
      if (isBlockedIpAddress(record.address)) {
        throw new SsrfBlockedError(
          rawUrl,
          `DNS resolved "${unbracketed}" to private or reserved IP "${record.address}"`
        );
      }
    }
  }

  return parsed;
}

export function extractReadableMarkdown(
  html: string,
  pageUrl: string
): { title: string | null; markdown: string } {
  const { document } = parseHTML(html);
  const reader = new Readability(document as unknown as Document);
  const article = reader.parse();

  const turndown = new TurndownService({
    headingStyle: "atx",
    codeBlockStyle: "fenced",
  });

  if (article?.content) {
    const markdown = turndown.turndown(article.content).trim();
    return {
      title: article.title?.trim() || null,
      markdown,
    };
  }

  const fallbackText = (document.body?.textContent ?? "").replace(/\s+/g, " ").trim();
  return {
    title: document.title?.trim() || pageUrl,
    markdown: fallbackText,
  };
}

export async function readUrlSafely(
  rawUrl: string,
  options: SafeUrlReadOptions = {}
): Promise<SafeUrlReadResult> {
  const minReadableChars = options.minReadableChars ?? DEFAULT_MIN_READABLE_CHARS;
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const timeoutMs = options.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const fetchImpl = options.fetchImpl ?? fetch;
  const dnsLookup = options.dnsLookup ?? defaultDnsLookup;

  let currentUrl = (await assertSafeResolvedUrl(rawUrl, dnsLookup)).toString();
  let response: Response | null = null;

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      response = await fetchImpl(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": "ProofOfPainBot/1.0 (+https://proofofpain.app)",
          Accept: "text/html,application/xhtml+xml,text/plain;q=0.9",
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) {
        throw new Error(`Redirect response (${response.status}) missing Location header`);
      }
      if (hop === maxRedirects) {
        throw new Error(`Exceeded maximum redirects (${maxRedirects})`);
      }

      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = (await assertSafeResolvedUrl(nextUrl, dnsLookup)).toString();
      continue;
    }

    break;
  }

  if (!response) {
    throw new Error("No HTTP response received");
  }

  let title: string | null = null;
  let markdown = "";

  if (response.ok) {
    const html = await response.text();
    const extracted = extractReadableMarkdown(html, currentUrl);
    title = extracted.title;
    markdown = extracted.markdown;
  }

  if (markdown.length < minReadableChars && options.fallbackReader) {
    // Re-validate final URL before invoking fallback reader
    await assertSafeResolvedUrl(currentUrl, dnsLookup);
    const fallback = await options.fallbackReader.read(currentUrl);
    if (fallback && fallback.markdown.trim().length > markdown.length) {
      return {
        url: rawUrl,
        finalUrl: currentUrl,
        title: fallback.title ?? title,
        markdown: fallback.markdown.trim(),
        usedFallback: true,
        provider: fallback.provider,
      };
    }
  }

  if (!response.ok) {
    throw new Error(`Failed to fetch URL (HTTP ${response.status})`);
  }

  return {
    url: rawUrl,
    finalUrl: currentUrl,
    title,
    markdown,
    usedFallback: false,
    provider: "native",
  };
}
