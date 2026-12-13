import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { getEnv } from "@/lib/env";

export interface RateLimitResult {
  success: boolean;
  limit: number;
  remaining: number;
  reset: number;
  mode: "upstash" | "noop";
}

let cachedRedis: Redis | null = null;
let cachedScanLimiter: Ratelimit | null = null;

export function getRedisClient(): Redis | null {
  if (cachedRedis) {
    return cachedRedis;
  }

  const env = getEnv();
  if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) {
    return null;
  }

  cachedRedis = new Redis({
    url: env.UPSTASH_REDIS_REST_URL,
    token: env.UPSTASH_REDIS_REST_TOKEN,
  });
  return cachedRedis;
}

export function getScanRateLimiter(): Ratelimit | null {
  if (cachedScanLimiter) {
    return cachedScanLimiter;
  }

  const redis = getRedisClient();
  if (!redis) {
    return null;
  }

  cachedScanLimiter = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(10, "1 h"),
    prefix: "pop:ratelimit:scan",
    analytics: false,
  });

  return cachedScanLimiter;
}

export async function checkScanRateLimit(identifier: string): Promise<RateLimitResult> {
  const limiter = getScanRateLimiter();
  if (!limiter) {
    return {
      success: true,
      limit: 10,
      remaining: 10,
      reset: Date.now() + 3_600_000,
      mode: "noop",
    };
  }

  const result = await limiter.limit(identifier);
  return {
    success: result.success,
    limit: result.limit,
    remaining: result.remaining,
    reset: result.reset,
    mode: "upstash",
  };
}
