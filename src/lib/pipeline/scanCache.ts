import crypto from "node:crypto";
import { and, desc, eq, gte } from "drizzle-orm";
import type { Redis } from "@upstash/redis";
import { getDb, products, scans, type Database } from "@/db";
import { canonicalizeUrl } from "@/lib/connectors/types";
import { getRedisClient } from "@/lib/services/redis";

export const SCAN_CACHE_TTL_SECONDS = 60 * 60 * 24; // 24 hours
export const SCAN_CACHE_TTL_MS = SCAN_CACHE_TTL_SECONDS * 1000;
const SCAN_CACHE_PREFIX = "pop:scan:v1:";

export function isCacheableCanonicalUrl(canonicalUrl: string): boolean {
  if (!canonicalUrl) return false;
  try {
    const parsed = new URL(canonicalUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    if (parsed.hostname.endsWith(".local")) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function computeScanCacheKey(canonicalUrl: string): string {
  const normalized = canonicalizeUrl(canonicalUrl).toLowerCase();
  const digest = crypto.createHash("sha256").update(normalized).digest("hex");
  return `${SCAN_CACHE_PREFIX}${digest}`;
}

function buildRedisCacheKey(cacheKey: string, workspaceId?: string): string {
  return workspaceId ? `${cacheKey}:ws:${workspaceId}` : cacheKey;
}

export interface ScanCacheHit {
  hit: true;
  scanId: string;
  cacheKey: string;
  completedAt: Date;
  source: "redis" | "postgres";
}

export interface ScanCacheMiss {
  hit: false;
  cacheKey: string;
}

export type ScanCacheLookupResult = ScanCacheHit | ScanCacheMiss;

export interface ScanCacheDeps {
  db?: Database;
  redis?: Redis | null;
  now?: Date;
}

export async function lookupCachedScan(
  canonicalUrl: string,
  options: ScanCacheDeps & {
    forceFresh?: boolean;
    excludeScanId?: string;
    workspaceId?: string;
  } = {}
): Promise<ScanCacheLookupResult> {
  const cacheKey = computeScanCacheKey(canonicalUrl);

  if (options.forceFresh || !isCacheableCanonicalUrl(canonicalUrl)) {
    return { hit: false, cacheKey };
  }

  const now = options.now ?? new Date();
  const cutoff = new Date(now.getTime() - SCAN_CACHE_TTL_MS);
  const db = options.db ?? getDb();
  const redis = options.redis !== undefined ? options.redis : getRedisClient();
  const redisKey = buildRedisCacheKey(cacheKey, options.workspaceId);

  // 1. Check Upstash Redis first
  if (redis) {
    try {
      const cachedScanId = await redis.get<string>(redisKey);
      if (cachedScanId && cachedScanId !== options.excludeScanId) {
        const [scanRow] = options.workspaceId
          ? await db
              .select({
                id: scans.id,
                status: scans.status,
                completedAt: scans.completedAt,
              })
              .from(scans)
              .innerJoin(products, eq(scans.productId, products.id))
              .where(and(eq(scans.id, cachedScanId), eq(products.workspaceId, options.workspaceId)))
              .limit(1)
          : await db
              .select({
                id: scans.id,
                status: scans.status,
                completedAt: scans.completedAt,
              })
              .from(scans)
              .where(eq(scans.id, cachedScanId))
              .limit(1);

        if (
          scanRow &&
          scanRow.status === "completed" &&
          scanRow.completedAt &&
          scanRow.completedAt.getTime() >= cutoff.getTime()
        ) {
          return {
            hit: true,
            scanId: scanRow.id,
            cacheKey,
            completedAt: scanRow.completedAt,
            source: "redis",
          };
        }
      }
    } catch {
      // Fall through to Postgres lookup if Redis is transiently unavailable
    }
  }

  // 2. Fallback to Postgres scans.cache_key lookup within 24h
  const rows = options.workspaceId
    ? await db
        .select({
          id: scans.id,
          completedAt: scans.completedAt,
        })
        .from(scans)
        .innerJoin(products, eq(scans.productId, products.id))
        .where(
          and(
            eq(scans.cacheKey, cacheKey),
            eq(scans.status, "completed"),
            gte(scans.completedAt, cutoff),
            eq(products.workspaceId, options.workspaceId)
          )
        )
        .orderBy(desc(scans.completedAt))
        .limit(5)
    : await db
        .select({
          id: scans.id,
          completedAt: scans.completedAt,
        })
        .from(scans)
        .where(
          and(
            eq(scans.cacheKey, cacheKey),
            eq(scans.status, "completed"),
            gte(scans.completedAt, cutoff)
          )
        )
        .orderBy(desc(scans.completedAt))
        .limit(5);

  const match = rows.find((row) => row.id !== options.excludeScanId && row.completedAt);
  if (!match || !match.completedAt) {
    return { hit: false, cacheKey };
  }

  // Backfill Redis with remaining TTL
  if (redis) {
    const remainingSeconds = Math.max(
      60,
      Math.floor((match.completedAt.getTime() + SCAN_CACHE_TTL_MS - now.getTime()) / 1000)
    );
    try {
      await redis.set(redisKey, match.id, { ex: remainingSeconds });
    } catch {
      // Non-fatal
    }
  }

  return {
    hit: true,
    scanId: match.id,
    cacheKey,
    completedAt: match.completedAt,
    source: "postgres",
  };
}

export async function writeScanCache(
  params: { scanId: string; canonicalUrl: string; workspaceId?: string },
  deps: ScanCacheDeps = {}
): Promise<string | null> {
  if (!isCacheableCanonicalUrl(params.canonicalUrl)) {
    return null;
  }

  const cacheKey = computeScanCacheKey(params.canonicalUrl);
  const db = deps.db ?? getDb();
  const redis = deps.redis !== undefined ? deps.redis : getRedisClient();

  await db.update(scans).set({ cacheKey }).where(eq(scans.id, params.scanId));

  if (redis) {
    const redisKey = buildRedisCacheKey(cacheKey, params.workspaceId);
    try {
      await redis.set(redisKey, params.scanId, { ex: SCAN_CACHE_TTL_SECONDS });
    } catch {
      // Non-fatal
    }
  }

  return cacheKey;
}

export async function invalidateScanCache(
  canonicalUrl: string,
  deps: Pick<ScanCacheDeps, "redis"> & { workspaceId?: string } = {}
): Promise<void> {
  if (!isCacheableCanonicalUrl(canonicalUrl)) {
    return;
  }

  const redis = deps.redis !== undefined ? deps.redis : getRedisClient();
  if (!redis) {
    return;
  }

  const cacheKey = computeScanCacheKey(canonicalUrl);
  const redisKey = buildRedisCacheKey(cacheKey, deps.workspaceId);
  try {
    await redis.del(redisKey);
  } catch {
    // Non-fatal
  }
}
