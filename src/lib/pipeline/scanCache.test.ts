import { describe, expect, it, vi } from "vitest";
import type { Redis } from "@upstash/redis";
import type { Database } from "@/db";
import {
  computeScanCacheKey,
  invalidateScanCache,
  lookupCachedScan,
  SCAN_CACHE_TTL_SECONDS,
  writeScanCache,
} from "./scanCache";

describe("24-hour canonical URL scan cache", () => {
  it("computes deterministic cache keys across equivalent canonical URLs", () => {
    const k1 = computeScanCacheKey("https://Example.com/app/?utm_source=hn#pricing");
    const k2 = computeScanCacheKey("https://example.com/app");
    expect(k1).toBe(k2);
    expect(k1.startsWith("pop:scan:v1:")).toBe(true);
  });

  it("returns a Redis cache hit when completed scan is within 24 hours", async () => {
    const now = new Date("2026-12-13T12:00:00Z");
    const completedAt = new Date("2026-12-13T06:00:00Z"); // 6 hours ago

    const mockRedis = {
      get: vi.fn().mockResolvedValue("scan-cached-1"),
      set: vi.fn(),
      del: vi.fn(),
    } as unknown as Redis;

    const mockDb = {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({
            limit: vi
              .fn()
              .mockResolvedValue([{ id: "scan-cached-1", status: "completed", completedAt }]),
          })),
        })),
      })),
    } as unknown as Database;

    const result = await lookupCachedScan("https://acme.dev", {
      db: mockDb,
      redis: mockRedis,
      now,
    });

    expect(result.hit).toBe(true);
    if (result.hit) {
      expect(result.scanId).toBe("scan-cached-1");
      expect(result.source).toBe("redis");
    }
  });

  it("falls back to Postgres cache_key lookup and backfills Redis on miss", async () => {
    const now = new Date("2026-12-13T12:00:00Z");
    const completedAt = new Date("2026-12-13T10:00:00Z");

    const mockRedis = {
      get: vi.fn().mockResolvedValue(null),
      set: vi.fn().mockResolvedValue("OK"),
      del: vi.fn(),
    } as unknown as Redis;

    const mockDb = {
      select: vi.fn(() => ({
        from: vi.fn(() => ({
          where: vi.fn(() => ({
            orderBy: vi.fn(() => ({
              limit: vi.fn().mockResolvedValue([{ id: "scan-pg-1", completedAt }]),
            })),
          })),
        })),
      })),
    } as unknown as Database;

    const result = await lookupCachedScan("https://acme.dev", {
      db: mockDb,
      redis: mockRedis,
      now,
    });

    expect(result.hit).toBe(true);
    if (result.hit) {
      expect(result.scanId).toBe("scan-pg-1");
      expect(result.source).toBe("postgres");
    }
    expect(mockRedis.set).toHaveBeenCalledTimes(1);
  });

  it("bypasses cache completely when forceFresh is true", async () => {
    const mockRedis = {
      get: vi.fn(),
      set: vi.fn(),
      del: vi.fn().mockResolvedValue(1),
    } as unknown as Redis;

    const mockDb = {
      select: vi.fn(),
    } as unknown as Database;

    const result = await lookupCachedScan("https://acme.dev", {
      db: mockDb,
      redis: mockRedis,
      forceFresh: true,
    });

    expect(result.hit).toBe(false);
    expect(mockRedis.get).not.toHaveBeenCalled();
    expect(mockDb.select).not.toHaveBeenCalled();

    await invalidateScanCache("https://acme.dev", { redis: mockRedis });
    expect(mockRedis.del).toHaveBeenCalledWith(computeScanCacheKey("https://acme.dev"));
  });

  it("writes cache key to Postgres and Redis with 24h TTL", async () => {
    const mockRedis = {
      set: vi.fn().mockResolvedValue("OK"),
    } as unknown as Redis;

    const whereMock = vi.fn().mockResolvedValue([]);
    const setMock = vi.fn(() => ({ where: whereMock }));
    const mockDb = {
      update: vi.fn(() => ({ set: setMock })),
    } as unknown as Database;

    const key = await writeScanCache(
      { scanId: "scan-new-1", canonicalUrl: "https://acme.dev" },
      { db: mockDb, redis: mockRedis }
    );

    expect(key).toBe(computeScanCacheKey("https://acme.dev"));
    expect(mockRedis.set).toHaveBeenCalledWith(key, "scan-new-1", {
      ex: SCAN_CACHE_TTL_SECONDS,
    });
  });
});
