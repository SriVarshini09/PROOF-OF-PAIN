export type EnforcementLayer = "request" | "ingestion";

export const BLOCKED_SOCIAL_ROOT_DOMAINS = [
  "reddit.com",
  "redd.it",
  "linkedin.com",
  "lnkd.in",
  "x.com",
  "twitter.com",
  "t.co",
  "twimg.com",
  "facebook.com",
  "fb.com",
  "instagram.com",
  "tiktok.com",
  "threads.net",
] as const;

export const BLOCKED_PROXY_EXACT_OR_ROOT_DOMAINS = [
  "xcancel.com",
  "fxtwitter.com",
  "vxtwitter.com",
  "fixupx.com",
  "twstalker.com",
  "sotwe.com",
  "nitter.net",
  "nitter.poast.org",
  "nitter.privacydev.net",
  "nitter.cz",
  "nitter.it",
  "nitter.unixfox.eu",
  "safereddit.com",
  "troddit.com",
  "unddit.com",
  "reveddit.com",
  "pullpush.io",
  "libreddit.de",
  "libreddit.kavin.rocks",
  "redlib.catsarch.com",
  "teddit.net",
] as const;

const BLOCKED_PROXY_LABEL_PREFIXES = ["nitter", "libreddit", "redlib", "teddit"] as const;

export const ALLOWED_PUBLIC_VENUE_DOMAINS = [
  "news.ycombinator.com",
  "github.com",
  "stackoverflow.com",
  "stackexchange.com",
  "serverfault.com",
  "superuser.com",
  "askubuntu.com",
  "dev.to",
  "lobste.rs",
  "indiehackers.com",
  "producthunt.com",
  "chromewebstore.google.com",
  "apps.shopify.com",
  "wordpress.org",
  "marketplace.atlassian.com",
] as const;

const ALLOWED_PUBLIC_SUBDOMAIN_PREFIXES = ["discuss.", "community.", "forum.", "forums."] as const;

export class BlockedDomainError extends Error {
  public readonly hostname: string;
  public readonly layer: EnforcementLayer;

  constructor(hostname: string, layer: EnforcementLayer, reason: string) {
    super(`Blocked domain "${hostname}" at ${layer} layer: ${reason}`);
    this.name = "BlockedDomainError";
    this.hostname = hostname;
    this.layer = layer;
  }
}

export function normalizeHostname(input: string): string {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) {
    return "";
  }

  let host = trimmed;
  if (trimmed.includes("://")) {
    try {
      host = new URL(trimmed).hostname.toLowerCase();
    } catch {
      return "";
    }
  } else {
    host = trimmed.split("/")[0]?.split(":")[0] ?? "";
  }

  return host.replace(/\.$/, "");
}

function matchesDomainOrSubdomain(hostname: string, rootDomain: string): boolean {
  return hostname === rootDomain || hostname.endsWith(`.${rootDomain}`);
}

function isBlockedHostnameOnly(hostname: string): { blocked: boolean; reason?: string } {
  if (!hostname) {
    return { blocked: true, reason: "empty or invalid hostname" };
  }

  for (const rootDomain of BLOCKED_SOCIAL_ROOT_DOMAINS) {
    if (matchesDomainOrSubdomain(hostname, rootDomain)) {
      return { blocked: true, reason: `disallowed social domain (${rootDomain})` };
    }
  }

  for (const proxyDomain of BLOCKED_PROXY_EXACT_OR_ROOT_DOMAINS) {
    if (matchesDomainOrSubdomain(hostname, proxyDomain)) {
      return { blocked: true, reason: `disallowed social mirror/proxy (${proxyDomain})` };
    }
  }

  const labels = hostname.split(".");
  for (const label of labels) {
    for (const prefix of BLOCKED_PROXY_LABEL_PREFIXES) {
      if (label === prefix || label.startsWith(`${prefix}-`)) {
        return { blocked: true, reason: `disallowed social proxy pattern (${prefix}.*)` };
      }
    }
  }

  return { blocked: false };
}

function extractEmbeddedUrls(rawUrl: string): string[] {
  const found: string[] = [];
  try {
    const parsed = new URL(rawUrl);

    // Check path segments for wrapped URLs like /web/20260101/https://reddit.com/... or /https://x.com/...
    const decodedPath = decodeURIComponent(parsed.pathname);
    const pathMatches = decodedPath.match(/https?:\/\/[^\s]+/gi);
    if (pathMatches) {
      found.push(...pathMatches);
    }

    // Also detect bare blocked domains inside proxy paths like r.jina.ai/reddit.com/...
    for (const rootDomain of BLOCKED_SOCIAL_ROOT_DOMAINS) {
      const escaped = rootDomain.replace(/\./g, "\\.");
      const regex = new RegExp(`(^|/)([a-z0-9-]+\\.)*${escaped}(/|$)`, "i");
      if (regex.test(decodedPath)) {
        found.push(`https://${rootDomain}`);
      }
    }

    // Check query parameters for proxied target URLs (?url=..., ?u=..., ?q=...)
    for (const [, value] of parsed.searchParams.entries()) {
      if (/^https?:\/\//i.test(value)) {
        found.push(value);
      }
    }
  } catch {
    // Ignore parse errors; handled by hostname check
  }

  return found;
}

export function checkDomainPolicy(urlOrHost: string): {
  allowed: boolean;
  hostname: string;
  reason?: string;
} {
  const hostname = normalizeHostname(urlOrHost);
  const direct = isBlockedHostnameOnly(hostname);
  if (direct.blocked) {
    return { allowed: false, hostname, reason: direct.reason };
  }

  if (urlOrHost.includes("://")) {
    const embeddedUrls = extractEmbeddedUrls(urlOrHost);
    for (const embedded of embeddedUrls) {
      const embeddedHost = normalizeHostname(embedded);
      const embeddedCheck = isBlockedHostnameOnly(embeddedHost);
      if (embeddedCheck.blocked) {
        return {
          allowed: false,
          hostname: embeddedHost || hostname,
          reason: `embedded ${embeddedCheck.reason}`,
        };
      }
    }
  }

  return { allowed: true, hostname };
}

export function isBlockedDomain(urlOrHost: string): boolean {
  return !checkDomainPolicy(urlOrHost).allowed;
}

export function isAllowedPublicVenue(urlOrHost: string): boolean {
  const policy = checkDomainPolicy(urlOrHost);
  if (!policy.allowed) {
    return false;
  }

  const host = policy.hostname;
  for (const allowedDomain of ALLOWED_PUBLIC_VENUE_DOMAINS) {
    if (matchesDomainOrSubdomain(host, allowedDomain)) {
      return true;
    }
  }

  for (const prefix of ALLOWED_PUBLIC_SUBDOMAIN_PREFIXES) {
    if (host.startsWith(prefix)) {
      return true;
    }
  }

  return false;
}

export function assertAllowedSourceUrl(url: string, layer: EnforcementLayer): URL {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new BlockedDomainError(url, layer, "malformed URL");
  }

  const policy = checkDomainPolicy(parsed.toString());
  if (!policy.allowed) {
    throw new BlockedDomainError(
      policy.hostname || parsed.hostname,
      layer,
      policy.reason ?? "blocked domain"
    );
  }

  return parsed;
}
