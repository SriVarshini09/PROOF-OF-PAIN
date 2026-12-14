import type { EvidenceItem, SourceHealthEntry } from "@/db/schema";
import { assertAllowedSourceUrl, checkDomainPolicy } from "@/lib/compliance/domainGuard";
import type { AppEnv } from "@/lib/env";

export type EvidenceSource = EvidenceItem["source"];

export interface ConnectorProblemStatement {
  id: string;
  statement: string;
  searchPhrases: string[];
}

export interface ConnectorCompetitor {
  name: string;
  url?: string | null;
  githubRepo?: string | null;
  trackGraveyard?: boolean;
}

export interface MarketplaceTargets {
  chromeWebStoreIds?: string[];
  shopifyAppSlugs?: string[];
  wordpressPluginSlugs?: string[];
  atlassianAppKeys?: string[];
}

export interface ConnectorQuery {
  searchPhrases: string[];
  problemStatements?: ConnectorProblemStatement[];
  competitors?: ConnectorCompetitor[];
  marketplaceTargets?: MarketplaceTargets;
  includeMarketplaces?: boolean;
  maxResultsPerQuery?: number;
  sinceDays?: number;
  now?: Date;
}

export interface ConnectorFetchOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  env?: Partial<AppEnv>;
}

export interface RawCandidate {
  source: EvidenceSource;
  url: string;
  canonicalUrl: string;
  title: string;
  excerpt: string;
  authorHandle: string | null;
  authorPublicLink: string | null;
  publishedAt: string;
  problemStatementId: string | null;
  isReplyFriendlyThread: boolean;
  isLockedOrArchivedThread: boolean;
  engagementScore: number;
  isCompetitorGraveyard?: boolean;
  metadata?: Record<string, unknown>;
}

export interface ConnectorResult {
  source: string;
  candidates: RawCandidate[];
  health: SourceHealthEntry;
  fallbackHealth?: SourceHealthEntry;
}

export interface SourceConnector {
  readonly name: string;
  fetch(query: ConnectorQuery, options?: ConnectorFetchOptions): Promise<ConnectorResult>;
}

export const DEFAULT_CONNECTOR_TIMEOUT_MS = 12_000;
export const DEFAULT_SINCE_DAYS = 90;

const TRACKING_PARAM_PREFIXES = ["utm_", "mc_", "fbclid", "gclid", "ref", "source", "si"] as const;

export function canonicalizeUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl.trim());
    parsed.hash = "";
    parsed.hostname = parsed.hostname.toLowerCase();

    if (
      (parsed.protocol === "https:" && parsed.port === "443") ||
      (parsed.protocol === "http:" && parsed.port === "80")
    ) {
      parsed.port = "";
    }

    const keysToDelete: string[] = [];
    for (const key of parsed.searchParams.keys()) {
      const lower = key.toLowerCase();
      if (
        TRACKING_PARAM_PREFIXES.some((prefix) =>
          prefix.endsWith("_") ? lower.startsWith(prefix) : lower === prefix
        )
      ) {
        keysToDelete.push(key);
      }
    }
    for (const key of keysToDelete) {
      parsed.searchParams.delete(key);
    }
    parsed.searchParams.sort();

    if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
      parsed.pathname = parsed.pathname.replace(/\/+$/, "");
    }

    return parsed.toString();
  } catch {
    return rawUrl.trim();
  }
}

export function assertRequestEndpointAllowed(url: string): URL {
  return assertAllowedSourceUrl(url, "request");
}

export function isIngestionUrlAllowed(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    return checkDomainPolicy(parsed.toString()).allowed;
  } catch {
    return false;
  }
}

export function stripHtmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&#x2F;/g, "/")
    .replace(/&nbsp;/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

export function buildQueryPhrases(
  query: ConnectorQuery,
  maxPhrases = 6
): Array<{ phrase: string; problemStatementId: string | null }> {
  const seen = new Set<string>();
  const pairs: Array<{ phrase: string; problemStatementId: string | null }> = [];

  const pushPhrase = (phrase: string, problemStatementId: string | null) => {
    const clean = phrase.trim();
    const key = clean.toLowerCase();
    if (!clean || seen.has(key) || pairs.length >= maxPhrases) {
      return;
    }
    seen.add(key);
    pairs.push({ phrase: clean, problemStatementId });
  };

  if (query.problemStatements && query.problemStatements.length > 0) {
    for (const ps of query.problemStatements) {
      for (const phrase of ps.searchPhrases) {
        pushPhrase(phrase, ps.id);
      }
    }
  }

  for (const phrase of query.searchPhrases) {
    pushPhrase(phrase, null);
  }

  return pairs;
}

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  options?: { fetchImpl?: typeof fetch; timeoutMs?: number }
): Promise<Response> {
  assertRequestEndpointAllowed(url);
  const fetchImpl = options?.fetchImpl ?? fetch;
  const timeoutMs = options?.timeoutMs ?? DEFAULT_CONNECTOR_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetchImpl(url, {
      ...init,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}
