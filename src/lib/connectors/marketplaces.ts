import { scrubPii } from "@/lib/compliance/piiScrubber";
import {
  DEFAULT_SINCE_DAYS,
  canonicalizeUrl,
  fetchWithTimeout,
  isIngestionUrlAllowed,
  stripHtmlToText,
  type ConnectorFetchOptions,
  type ConnectorQuery,
  type ConnectorResult,
  type RawCandidate,
  type SourceConnector,
} from "./types";

const MAX_REVIEW_STARS = 3;
const MIN_REVIEW_STARS = 1;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

interface ParsedMarketplaceReview {
  url: string;
  title: string;
  body: string;
  rating: number;
  authorHandle: string | null;
  publishedAt: string | Date;
  helpfulVotes?: number;
}

function isWithinCutoff(publishedAt: string | Date, sinceDays: number, now: Date): Date | null {
  const parsed = publishedAt instanceof Date ? publishedAt : new Date(publishedAt);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  const cutoffMs = now.getTime() - sinceDays * MS_PER_DAY;
  if (parsed.getTime() < cutoffMs) {
    return null;
  }
  return parsed;
}

function finalizeMarketplaceCandidate(
  review: ParsedMarketplaceReview,
  meta: { marketplace: string; target: string; sinceDays: number; now: Date }
): RawCandidate | null {
  if (
    !Number.isFinite(review.rating) ||
    review.rating < MIN_REVIEW_STARS ||
    review.rating > MAX_REVIEW_STARS
  ) {
    return null;
  }

  if (!isIngestionUrlAllowed(review.url)) {
    return null;
  }

  const publishedDate = isWithinCutoff(review.publishedAt, meta.sinceDays, meta.now);
  if (!publishedDate) {
    return null;
  }

  const cleanTitle = scrubPii(stripHtmlToText(review.title)).cleanText.trim();
  const cleanBody = scrubPii(stripHtmlToText(review.body)).cleanText.trim();
  if (!cleanBody || cleanBody.length < 15) {
    return null;
  }

  const excerpt =
    cleanTitle && !cleanBody.startsWith(cleanTitle) ? `${cleanTitle} — ${cleanBody}` : cleanBody;

  const cleanAuthor = review.authorHandle
    ? scrubPii(review.authorHandle.trim()).cleanText.slice(0, 80) || null
    : null;

  return {
    source: "marketplace",
    url: review.url,
    canonicalUrl: canonicalizeUrl(review.url),
    title: cleanTitle || `${meta.target} (${review.rating}-star review)`,
    excerpt: excerpt.slice(0, 2000),
    authorHandle: cleanAuthor,
    authorPublicLink: null,
    publishedAt: publishedDate.toISOString(),
    problemStatementId: null,
    isReplyFriendlyThread: false,
    isLockedOrArchivedThread: false,
    engagementScore: (4 - review.rating) * 3 + (review.helpfulVotes ?? 0),
    metadata: {
      marketplace: meta.marketplace,
      target: meta.target,
      rating: review.rating,
    },
  };
}

function uniqueStrings(values: ReadonlyArray<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const val of values) {
    const clean = val?.trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

function extractTargetsFromCompetitors(
  query: ConnectorQuery,
  extractor: (url: string) => string | null
): string[] {
  const found: string[] = [];
  for (const comp of query.competitors ?? []) {
    if (!comp.url) continue;
    const extracted = extractor(comp.url);
    if (extracted) {
      found.push(extracted);
    }
  }
  return found;
}

function computeHealthStatus(
  attempted: number,
  failed: number
): "ok" | "degraded" | "failed" | "skipped" {
  if (attempted === 0) return "skipped";
  if (failed === 0) return "ok";
  if (failed < attempted) return "degraded";
  return "failed";
}

function extractXmlTag(block: string, tagName: string): string {
  const escaped = tagName.replace(":", "\\:");
  const regex = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)</${escaped}>`, "i");
  const match = block.match(regex);
  if (!match?.[1]) return "";
  return match[1].replace(/^<!\[CDATA\[|\]\]>$/g, "").trim();
}

function extractStarRatingFromText(text: string): number | null {
  const match = text.match(/\b([1-5])(?:\.0)?\s*(?:out\s+of\s+5\s*)?stars?\b/i);
  if (match?.[1]) {
    return Number.parseInt(match[1], 10);
  }
  const slashMatch = text.match(/\b([1-5])\s*\/\s*5\b/);
  if (slashMatch?.[1]) {
    return Number.parseInt(slashMatch[1], 10);
  }
  return null;
}

/**
 * 1. Chrome Web Store 1–3 star public review connector
 */
export class ChromeWebStoreConnector implements SourceConnector {
  public readonly name = "chrome_web_store";

  public async fetch(
    query: ConnectorQuery,
    options?: ConnectorFetchOptions
  ): Promise<ConnectorResult> {
    const startedAt = Date.now();
    const now = query.now ?? new Date();
    const sinceDays = query.sinceDays ?? DEFAULT_SINCE_DAYS;

    const inferred = extractTargetsFromCompetitors(query, (rawUrl) => {
      const m = rawUrl.match(/chromewebstore\.google\.com\/detail\/(?:[^/]+\/)?([a-z]{32})/i);
      return m?.[1] ?? null;
    });
    const targets = uniqueStrings([
      ...(query.marketplaceTargets?.chromeWebStoreIds ?? []),
      ...inferred,
    ]);

    if (targets.length === 0) {
      return {
        source: this.name,
        candidates: [],
        health: { source: this.name, status: "skipped", fetchedCount: 0, latencyMs: 0 },
      };
    }

    const candidates: RawCandidate[] = [];
    const seenUrls = new Set<string>();
    const errors: string[] = [];
    let failedCount = 0;

    for (const extId of targets.slice(0, 5)) {
      const endpoint = `https://chromewebstore.google.com/detail/${encodeURIComponent(extId)}/reviews`;
      try {
        const res = await fetchWithTimeout(
          endpoint,
          {
            method: "GET",
            headers: {
              Accept: "application/json, text/html;q=0.9",
              "User-Agent": "ProofOfPainBot/1.0 (+https://proofofpain.com)",
            },
          },
          options
        );

        if (!res.ok) {
          failedCount += 1;
          errors.push(`${extId}: HTTP ${res.status}`);
          continue;
        }

        const contentType = res.headers.get("content-type") ?? "";
        const rawText = await res.text();
        const parsedReviews: ParsedMarketplaceReview[] = [];

        if (contentType.includes("application/json") || rawText.trim().startsWith("{")) {
          const json = JSON.parse(rawText) as {
            reviews?: Array<{
              id?: string;
              rating?: number;
              stars?: number;
              title?: string;
              text?: string;
              comment?: string;
              author?: string;
              publishedAt?: string;
              date?: string;
              url?: string;
            }>;
          };
          for (const r of json.reviews ?? []) {
            parsedReviews.push({
              url: r.url ?? `${endpoint}#review-${r.id ?? parsedReviews.length + 1}`,
              title: r.title ?? `Chrome Web Store review (${extId})`,
              body: r.text ?? r.comment ?? "",
              rating: r.rating ?? r.stars ?? 0,
              authorHandle: r.author ?? null,
              publishedAt: r.publishedAt ?? r.date ?? "",
            });
          }
        } else {
          // Parse public HTML review blocks with data-rating / datetime attributes
          const blockRegex = /<article[^>]*data-rating="([1-5])"[^>]*>([\s\S]*?)<\/article>/gi;
          let match: RegExpExecArray | null;
          let idx = 0;
          while ((match = blockRegex.exec(rawText)) !== null) {
            idx += 1;
            const rating = Number.parseInt(match[1]!, 10);
            const block = match[2]!;
            const timeMatch = block.match(/datetime="([^"]+)"/i);
            const authorMatch = block.match(/data-author="([^"]+)"/i);
            parsedReviews.push({
              url: `${endpoint}#review-${idx}`,
              title: `Chrome Web Store review (${extId})`,
              body: stripHtmlToText(block),
              rating,
              authorHandle: authorMatch?.[1] ?? null,
              publishedAt: timeMatch?.[1] ?? "",
            });
          }
        }

        for (const rev of parsedReviews) {
          const candidate = finalizeMarketplaceCandidate(rev, {
            marketplace: this.name,
            target: extId,
            sinceDays,
            now,
          });
          if (candidate && !seenUrls.has(candidate.canonicalUrl)) {
            seenUrls.add(candidate.canonicalUrl);
            candidates.push(candidate);
          }
        }
      } catch (err) {
        failedCount += 1;
        errors.push(`${extId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    const attempted = Math.min(targets.length, 5);
    return {
      source: this.name,
      candidates,
      health: {
        source: this.name,
        status: computeHealthStatus(attempted, failedCount),
        fetchedCount: candidates.length,
        latencyMs: Date.now() - startedAt,
        ...(errors.length > 0 ? { error: errors.join("; ") } : {}),
      },
    };
  }
}

/**
 * 2. Shopify App Store 1–3 star public review connector
 */
export class ShopifyAppStoreConnector implements SourceConnector {
  public readonly name = "shopify_app_store";

  public async fetch(
    query: ConnectorQuery,
    options?: ConnectorFetchOptions
  ): Promise<ConnectorResult> {
    const startedAt = Date.now();
    const now = query.now ?? new Date();
    const sinceDays = query.sinceDays ?? DEFAULT_SINCE_DAYS;

    const inferred = extractTargetsFromCompetitors(query, (rawUrl) => {
      const m = rawUrl.match(/apps\.shopify\.com\/([a-z0-9-_]+)/i);
      return m?.[1] ?? null;
    });
    const targets = uniqueStrings([
      ...(query.marketplaceTargets?.shopifyAppSlugs ?? []),
      ...inferred,
    ]);

    if (targets.length === 0) {
      return {
        source: this.name,
        candidates: [],
        health: { source: this.name, status: "skipped", fetchedCount: 0, latencyMs: 0 },
      };
    }

    const candidates: RawCandidate[] = [];
    const seenUrls = new Set<string>();
    const errors: string[] = [];
    let failedCount = 0;

    for (const slug of targets.slice(0, 5)) {
      const endpoint = `https://apps.shopify.com/${encodeURIComponent(slug)}/reviews?ratings[]=1&ratings[]=2&ratings[]=3`;
      try {
        const res = await fetchWithTimeout(
          endpoint,
          {
            method: "GET",
            headers: {
              Accept: "application/json, text/html;q=0.9",
              "User-Agent": "ProofOfPainBot/1.0 (+https://proofofpain.com)",
            },
          },
          options
        );

        if (!res.ok) {
          failedCount += 1;
          errors.push(`${slug}: HTTP ${res.status}`);
          continue;
        }

        const contentType = res.headers.get("content-type") ?? "";
        const rawText = await res.text();
        const parsedReviews: ParsedMarketplaceReview[] = [];

        if (contentType.includes("application/json") || rawText.trim().startsWith("{")) {
          const json = JSON.parse(rawText) as {
            reviews?: Array<{
              id?: string | number;
              rating?: number;
              body?: string;
              text?: string;
              merchant?: string;
              author?: string;
              created_at?: string;
              publishedAt?: string;
              url?: string;
            }>;
          };
          for (const r of json.reviews ?? []) {
            parsedReviews.push({
              url:
                r.url ??
                `https://apps.shopify.com/${encodeURIComponent(slug)}/reviews#review-${r.id ?? parsedReviews.length + 1}`,
              title: `Shopify App Store review (${slug})`,
              body: r.body ?? r.text ?? "",
              rating: r.rating ?? 0,
              authorHandle: r.merchant ?? r.author ?? null,
              publishedAt: r.created_at ?? r.publishedAt ?? "",
            });
          }
        } else {
          const blockRegex =
            /<div[^>]*data-review-content-id="([^"]+)"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi;
          let match: RegExpExecArray | null;
          while ((match = blockRegex.exec(rawText)) !== null) {
            const reviewId = match[1]!;
            const block = match[2]!;
            const rating = extractStarRatingFromText(block) ?? 0;
            const timeMatch = block.match(/datetime="([^"]+)"/i);
            const authorMatch = block.match(/data-merchant-name="([^"]+)"/i);
            parsedReviews.push({
              url: `https://apps.shopify.com/${encodeURIComponent(slug)}/reviews#review-${reviewId}`,
              title: `Shopify App Store review (${slug})`,
              body: stripHtmlToText(block),
              rating,
              authorHandle: authorMatch?.[1] ?? null,
              publishedAt: timeMatch?.[1] ?? "",
            });
          }
        }

        for (const rev of parsedReviews) {
          const candidate = finalizeMarketplaceCandidate(rev, {
            marketplace: this.name,
            target: slug,
            sinceDays,
            now,
          });
          if (candidate && !seenUrls.has(candidate.canonicalUrl)) {
            seenUrls.add(candidate.canonicalUrl);
            candidates.push(candidate);
          }
        }
      } catch (err) {
        failedCount += 1;
        errors.push(`${slug}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    const attempted = Math.min(targets.length, 5);
    return {
      source: this.name,
      candidates,
      health: {
        source: this.name,
        status: computeHealthStatus(attempted, failedCount),
        fetchedCount: candidates.length,
        latencyMs: Date.now() - startedAt,
        ...(errors.length > 0 ? { error: errors.join("; ") } : {}),
      },
    };
  }
}

/**
 * 3. WordPress Plugin Directory 1–3 star public review RSS/feed connector
 */
export class WordPressPluginConnector implements SourceConnector {
  public readonly name = "wordpress_plugins";

  public async fetch(
    query: ConnectorQuery,
    options?: ConnectorFetchOptions
  ): Promise<ConnectorResult> {
    const startedAt = Date.now();
    const now = query.now ?? new Date();
    const sinceDays = query.sinceDays ?? DEFAULT_SINCE_DAYS;

    const inferred = extractTargetsFromCompetitors(query, (rawUrl) => {
      const m = rawUrl.match(/wordpress\.org\/(?:plugins|support\/plugin)\/([a-z0-9-_]+)/i);
      return m?.[1] ?? null;
    });
    const targets = uniqueStrings([
      ...(query.marketplaceTargets?.wordpressPluginSlugs ?? []),
      ...inferred,
    ]);

    if (targets.length === 0) {
      return {
        source: this.name,
        candidates: [],
        health: { source: this.name, status: "skipped", fetchedCount: 0, latencyMs: 0 },
      };
    }

    const candidates: RawCandidate[] = [];
    const seenUrls = new Set<string>();
    const errors: string[] = [];
    let failedCount = 0;

    for (const slug of targets.slice(0, 5)) {
      const endpoint = `https://wordpress.org/support/plugin/${encodeURIComponent(slug)}/reviews/feed/`;
      try {
        const res = await fetchWithTimeout(
          endpoint,
          {
            method: "GET",
            headers: {
              Accept: "application/rss+xml, application/xml, text/xml;q=0.9",
              "User-Agent": "ProofOfPainBot/1.0 (+https://proofofpain.com)",
            },
          },
          options
        );

        if (!res.ok) {
          failedCount += 1;
          errors.push(`${slug}: HTTP ${res.status}`);
          continue;
        }

        const xml = await res.text();
        const itemRegex = /<item>([\s\S]*?)<\/item>/gi;
        let match: RegExpExecArray | null;

        while ((match = itemRegex.exec(xml)) !== null) {
          const itemXml = match[1]!;
          const title = extractXmlTag(itemXml, "title");
          const link = extractXmlTag(itemXml, "link");
          const pubDate = extractXmlTag(itemXml, "pubDate");
          const creator = extractXmlTag(itemXml, "dc:creator");
          const description =
            extractXmlTag(itemXml, "content:encoded") || extractXmlTag(itemXml, "description");
          const explicitRatingTag = extractXmlTag(itemXml, "rating");

          const rating =
            (explicitRatingTag ? Number.parseInt(explicitRatingTag, 10) : null) ??
            extractStarRatingFromText(`${title} ${description}`) ??
            0;

          if (!link) continue;

          const candidate = finalizeMarketplaceCandidate(
            {
              url: link,
              title,
              body: description,
              rating,
              authorHandle: creator || null,
              publishedAt: pubDate,
            },
            {
              marketplace: this.name,
              target: slug,
              sinceDays,
              now,
            }
          );

          if (candidate && !seenUrls.has(candidate.canonicalUrl)) {
            seenUrls.add(candidate.canonicalUrl);
            candidates.push(candidate);
          }
        }
      } catch (err) {
        failedCount += 1;
        errors.push(`${slug}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    const attempted = Math.min(targets.length, 5);
    return {
      source: this.name,
      candidates,
      health: {
        source: this.name,
        status: computeHealthStatus(attempted, failedCount),
        fetchedCount: candidates.length,
        latencyMs: Date.now() - startedAt,
        ...(errors.length > 0 ? { error: errors.join("; ") } : {}),
      },
    };
  }
}

/**
 * 4. Atlassian Marketplace 1–3 star public REST API v2 review connector
 */
export class AtlassianMarketplaceConnector implements SourceConnector {
  public readonly name = "atlassian_marketplace";

  public async fetch(
    query: ConnectorQuery,
    options?: ConnectorFetchOptions
  ): Promise<ConnectorResult> {
    const startedAt = Date.now();
    const now = query.now ?? new Date();
    const sinceDays = query.sinceDays ?? DEFAULT_SINCE_DAYS;
    const limit = Math.min(50, Math.max(10, query.maxResultsPerQuery ?? 25));

    const inferred = extractTargetsFromCompetitors(query, (rawUrl) => {
      const m = rawUrl.match(/marketplace\.atlassian\.com\/apps\/\d+\/([a-z0-9._-]+)/i);
      return m?.[1] ?? null;
    });
    const targets = uniqueStrings([
      ...(query.marketplaceTargets?.atlassianAppKeys ?? []),
      ...inferred,
    ]);

    if (targets.length === 0) {
      return {
        source: this.name,
        candidates: [],
        health: { source: this.name, status: "skipped", fetchedCount: 0, latencyMs: 0 },
      };
    }

    const candidates: RawCandidate[] = [];
    const seenUrls = new Set<string>();
    const errors: string[] = [];
    let failedCount = 0;

    for (const appKey of targets.slice(0, 5)) {
      const endpoint = `https://marketplace.atlassian.com/rest/2/addons/${encodeURIComponent(appKey)}/reviews?limit=${limit}&sort=recent`;
      try {
        const res = await fetchWithTimeout(
          endpoint,
          {
            method: "GET",
            headers: {
              Accept: "application/json",
              "User-Agent": "ProofOfPainBot/1.0 (+https://proofofpain.com)",
            },
          },
          options
        );

        if (!res.ok) {
          failedCount += 1;
          errors.push(`${appKey}: HTTP ${res.status}`);
          continue;
        }

        const payload = (await res.json()) as {
          _embedded?: {
            reviews?: Array<{
              id?: string | number;
              stars?: number;
              review?: string;
              date?: string;
              helpfulVotes?: number;
              _embedded?: {
                author?: { name?: string };
              };
              author?: { name?: string };
              _links?: {
                alternate?: { href?: string };
                self?: { href?: string };
              };
            }>;
          };
        };

        for (const r of payload._embedded?.reviews ?? []) {
          const rawHref = r._links?.alternate?.href ?? r._links?.self?.href;
          const reviewUrl = rawHref
            ? rawHref.startsWith("http")
              ? rawHref
              : `https://marketplace.atlassian.com${rawHref}`
            : `https://marketplace.atlassian.com/addons/${encodeURIComponent(appKey)}/reviews#${r.id ?? "item"}`;

          const candidate = finalizeMarketplaceCandidate(
            {
              url: reviewUrl,
              title: `Atlassian Marketplace review (${appKey})`,
              body: r.review ?? "",
              rating: r.stars ?? 0,
              authorHandle: r._embedded?.author?.name ?? r.author?.name ?? null,
              publishedAt: r.date ?? "",
              helpfulVotes: r.helpfulVotes ?? 0,
            },
            {
              marketplace: this.name,
              target: appKey,
              sinceDays,
              now,
            }
          );

          if (candidate && !seenUrls.has(candidate.canonicalUrl)) {
            seenUrls.add(candidate.canonicalUrl);
            candidates.push(candidate);
          }
        }
      } catch (err) {
        failedCount += 1;
        errors.push(`${appKey}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    const attempted = Math.min(targets.length, 5);
    return {
      source: this.name,
      candidates,
      health: {
        source: this.name,
        status: computeHealthStatus(attempted, failedCount),
        fetchedCount: candidates.length,
        latencyMs: Date.now() - startedAt,
        ...(errors.length > 0 ? { error: errors.join("; ") } : {}),
      },
    };
  }
}

export function createMarketplaceConnectors(): SourceConnector[] {
  return [
    new ChromeWebStoreConnector(),
    new ShopifyAppStoreConnector(),
    new WordPressPluginConnector(),
    new AtlassianMarketplaceConnector(),
  ];
}

export function hasMarketplaceTargets(query: ConnectorQuery): boolean {
  const targets = query.marketplaceTargets;
  if (
    targets &&
    ((targets.chromeWebStoreIds?.length ?? 0) > 0 ||
      (targets.shopifyAppSlugs?.length ?? 0) > 0 ||
      (targets.wordpressPluginSlugs?.length ?? 0) > 0 ||
      (targets.atlassianAppKeys?.length ?? 0) > 0)
  ) {
    return true;
  }

  for (const comp of query.competitors ?? []) {
    if (!comp.url) continue;
    if (
      /chromewebstore\.google\.com|apps\.shopify\.com|wordpress\.org\/(?:plugins|support\/plugin)|marketplace\.atlassian\.com/i.test(
        comp.url
      )
    ) {
      return true;
    }
  }

  return false;
}
