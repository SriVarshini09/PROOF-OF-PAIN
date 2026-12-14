import { getEnv, type AppEnv } from "@/lib/env";
import { recordLlmTelemetry } from "@/lib/services/langfuse";
import { getRedisClient } from "@/lib/services/redis";

export const DEFAULT_GLOBAL_DAILY_SCAN_CAP = 1000;
export const DEFAULT_GLOBAL_DAILY_SPEND_CAP_CENTS = 7000; // $70.00/day
export const DEFAULT_SPEND_WARN_RATIO = 0.8;
const DAILY_COUNTER_TTL_SECONDS = 36 * 60 * 60; // 36h to safely span UTC rollover

export interface SpendGuardConfig {
  dailyScanCap: number;
  dailySpendCapCents: number;
  warnRatio: number;
  alertWebhookUrl?: string;
}

export interface DailySpendUsage {
  dayKey: string;
  scansToday: number;
  spendCentsToday: number;
  scanRatio: number;
  spendRatio: number;
  mode: "upstash" | "memory";
}

export type SpendAlarmLevel = "warning_80pct" | "hard_cap_100pct";

export interface SpendAlarmEvent {
  level: SpendAlarmLevel;
  dayKey: string;
  reason: string;
  scansToday: number;
  dailyScanCap: number;
  spendCentsToday: number;
  dailySpendCapCents: number;
  scanId?: string;
}

export interface SpendGuardCheckResult {
  allowed: boolean;
  statusCode: 200 | 429 | 503;
  retryAfterSeconds: number;
  reason: string | null;
  usage: DailySpendUsage;
  config: SpendGuardConfig;
  alarmTriggered: SpendAlarmLevel | null;
}

export interface SpendGuardRedisLike {
  get<T = unknown>(key: string): Promise<T | null>;
  incr(key: string): Promise<number>;
  incrby(key: string, amount: number): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
  set(key: string, value: unknown, opts?: { ex?: number; nx?: boolean }): Promise<unknown>;
}

export interface SpendGuardOptions {
  env?: Partial<AppEnv>;
  redis?: SpendGuardRedisLike | null;
  now?: Date;
  scanId?: string;
  fetchImpl?: typeof fetch;
  onAlarm?: (event: SpendAlarmEvent) => Promise<void> | void;
}

// Safe in-memory fallback when Upstash Redis is unconfigured
const memoryScans = new Map<string, number>();
const memorySpendCents = new Map<string, number>();
const memoryAlertsSent = new Set<string>();

export function resetInMemorySpendGuard(): void {
  memoryScans.clear();
  memorySpendCents.clear();
  memoryAlertsSent.clear();
}

export function getUtcDayKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

export function secondsUntilNextUtcDay(now: Date = new Date()): number {
  const nextUtcMidnight = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0,
    0
  );
  return Math.max(60, Math.ceil((nextUtcMidnight - now.getTime()) / 1000));
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return parsed;
}

function parseWarnRatio(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseFloat(raw);
  if (!Number.isFinite(parsed) || parsed <= 0 || parsed >= 1) return fallback;
  return parsed;
}

export function getSpendGuardConfig(envOverride?: Partial<AppEnv>): SpendGuardConfig {
  const env = envOverride ? { ...getEnv(), ...envOverride } : getEnv();
  return {
    dailyScanCap: parsePositiveInt(env.GLOBAL_DAILY_SCAN_CAP, DEFAULT_GLOBAL_DAILY_SCAN_CAP),
    dailySpendCapCents: parsePositiveInt(
      env.GLOBAL_DAILY_SPEND_CAP_CENTS,
      DEFAULT_GLOBAL_DAILY_SPEND_CAP_CENTS
    ),
    warnRatio: parseWarnRatio(env.SPEND_ALERT_WARN_RATIO, DEFAULT_SPEND_WARN_RATIO),
    alertWebhookUrl: env.SPEND_ALERT_WEBHOOK_URL,
  };
}

function scanCounterKey(dayKey: string): string {
  return `pop:guard:scans:${dayKey}`;
}

function spendCounterKey(dayKey: string): string {
  return `pop:guard:spend_cents:${dayKey}`;
}

function alertMarkerKey(dayKey: string, level: SpendAlarmLevel): string {
  return `pop:guard:alert:${dayKey}:${level}`;
}

function resolveRedis(options?: SpendGuardOptions): SpendGuardRedisLike | null {
  if (options?.redis !== undefined) {
    return options.redis;
  }
  return getRedisClient() as SpendGuardRedisLike | null;
}

async function readDailyCounters(
  dayKey: string,
  redis: SpendGuardRedisLike | null
): Promise<{ scansToday: number; spendCentsToday: number; mode: "upstash" | "memory" }> {
  if (redis) {
    try {
      const [rawScans, rawSpend] = await Promise.all([
        redis.get<number | string>(scanCounterKey(dayKey)),
        redis.get<number | string>(spendCounterKey(dayKey)),
      ]);
      return {
        scansToday: Math.max(0, Number(rawScans ?? 0) || 0),
        spendCentsToday: Math.max(0, Number(rawSpend ?? 0) || 0),
        mode: "upstash",
      };
    } catch {
      // Fall through to in-memory fallback on transient Redis failure
    }
  }

  return {
    scansToday: memoryScans.get(dayKey) ?? 0,
    spendCentsToday: memorySpendCents.get(dayKey) ?? 0,
    mode: "memory",
  };
}

async function claimAlertOnce(
  dayKey: string,
  level: SpendAlarmLevel,
  redis: SpendGuardRedisLike | null
): Promise<boolean> {
  const key = alertMarkerKey(dayKey, level);
  if (redis) {
    try {
      const res = await redis.set(key, "1", { ex: DAILY_COUNTER_TTL_SECONDS, nx: true });
      return res === "OK" || res === true;
    } catch {
      // Fallback to in-memory dedupe
    }
  }

  if (memoryAlertsSent.has(key)) {
    return false;
  }
  memoryAlertsSent.add(key);
  return true;
}

async function emitSpendAlarm(
  event: SpendAlarmEvent,
  config: SpendGuardConfig,
  redis: SpendGuardRedisLike | null,
  options?: SpendGuardOptions
): Promise<boolean> {
  const shouldEmit = await claimAlertOnce(event.dayKey, event.level, redis);
  if (!shouldEmit) {
    return false;
  }

  // Record in Langfuse when configured (no-op otherwise)
  try {
    recordLlmTelemetry({
      traceName: `spend-guard.${event.level}`,
      model: "system-spend-guard",
      scanId: event.scanId,
      costUsd: event.spendCentsToday / 100,
      metadata: {
        dayKey: event.dayKey,
        reason: event.reason,
        scansToday: event.scansToday,
        dailyScanCap: event.dailyScanCap,
        spendCentsToday: event.spendCentsToday,
        dailySpendCapCents: event.dailySpendCapCents,
      },
    });
  } catch {
    // Telemetry is non-fatal
  }

  if (options?.onAlarm) {
    try {
      await options.onAlarm(event);
    } catch {
      // Non-fatal
    }
  }

  if (config.alertWebhookUrl) {
    const fetchImpl = options?.fetchImpl ?? fetch;
    try {
      await fetchImpl(config.alertWebhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service: "proof-of-pain",
          type: "spend_guard_alarm",
          ...event,
          text: `[Proof of Pain] ${event.level.toUpperCase()} (${event.dayKey}): ${event.reason} — Scans ${event.scansToday}/${event.dailyScanCap}, Spend $${(event.spendCentsToday / 100).toFixed(2)}/$${(event.dailySpendCapCents / 100).toFixed(2)}`,
        }),
      });
    } catch {
      // Alert webhook failures never break request handling
    }
  }

  return true;
}

function buildUsage(
  dayKey: string,
  scansToday: number,
  spendCentsToday: number,
  mode: "upstash" | "memory",
  config: SpendGuardConfig
): DailySpendUsage {
  return {
    dayKey,
    scansToday,
    spendCentsToday,
    scanRatio: config.dailyScanCap > 0 ? scansToday / config.dailyScanCap : 1,
    spendRatio: config.dailySpendCapCents > 0 ? spendCentsToday / config.dailySpendCapCents : 1,
    mode,
  };
}

export async function getDailySpendStatus(
  options?: SpendGuardOptions
): Promise<{ usage: DailySpendUsage; config: SpendGuardConfig }> {
  const now = options?.now ?? new Date();
  const dayKey = getUtcDayKey(now);
  const config = getSpendGuardConfig(options?.env);
  const redis = resolveRedis(options);
  const counters = await readDailyCounters(dayKey, redis);
  return {
    usage: buildUsage(dayKey, counters.scansToday, counters.spendCentsToday, counters.mode, config),
    config,
  };
}

/**
 * Checks the global daily scan count and daily spend ceiling before starting a fresh scan.
 * - At 100% of scan cap -> hard block (429 Too Many Requests + Retry-After)
 * - At 100% of spend cap -> hard block (503 Service Unavailable + Retry-After)
 * - At >= 80% warning threshold -> allows scan and fires deduplicated alarm
 */
export async function checkAndReserveDailyScanSlot(
  options?: SpendGuardOptions
): Promise<SpendGuardCheckResult> {
  const now = options?.now ?? new Date();
  const dayKey = getUtcDayKey(now);
  const config = getSpendGuardConfig(options?.env);
  const redis = resolveRedis(options);
  const retryAfterSeconds = secondsUntilNextUtcDay(now);

  const current = await readDailyCounters(dayKey, redis);

  // Check spend cap first (hard ceiling -> 503)
  if (current.spendCentsToday >= config.dailySpendCapCents) {
    const reason = `Global daily AI spend ceiling ($${(config.dailySpendCapCents / 100).toFixed(2)}) reached for ${dayKey}.`;
    const usage = buildUsage(
      dayKey,
      current.scansToday,
      current.spendCentsToday,
      current.mode,
      config
    );
    await emitSpendAlarm(
      {
        level: "hard_cap_100pct",
        dayKey,
        reason,
        scansToday: current.scansToday,
        dailyScanCap: config.dailyScanCap,
        spendCentsToday: current.spendCentsToday,
        dailySpendCapCents: config.dailySpendCapCents,
        scanId: options?.scanId,
      },
      config,
      redis,
      options
    );

    return {
      allowed: false,
      statusCode: 503,
      retryAfterSeconds,
      reason,
      usage,
      config,
      alarmTriggered: "hard_cap_100pct",
    };
  }

  // Check daily scan cap (hard ceiling -> 429)
  if (current.scansToday >= config.dailyScanCap) {
    const reason = `Global daily scan cap (${config.dailyScanCap} scans/day) reached for ${dayKey}.`;
    const usage = buildUsage(
      dayKey,
      current.scansToday,
      current.spendCentsToday,
      current.mode,
      config
    );
    await emitSpendAlarm(
      {
        level: "hard_cap_100pct",
        dayKey,
        reason,
        scansToday: current.scansToday,
        dailyScanCap: config.dailyScanCap,
        spendCentsToday: current.spendCentsToday,
        dailySpendCapCents: config.dailySpendCapCents,
        scanId: options?.scanId,
      },
      config,
      redis,
      options
    );

    return {
      allowed: false,
      statusCode: 429,
      retryAfterSeconds,
      reason,
      usage,
      config,
      alarmTriggered: "hard_cap_100pct",
    };
  }

  // Reserve 1 scan slot
  let nextScansToday = current.scansToday + 1;
  let effectiveMode: "upstash" | "memory" = current.mode;

  if (redis) {
    try {
      nextScansToday = await redis.incr(scanCounterKey(dayKey));
      await redis.expire(scanCounterKey(dayKey), DAILY_COUNTER_TTL_SECONDS);
      effectiveMode = "upstash";
    } catch {
      nextScansToday = (memoryScans.get(dayKey) ?? current.scansToday) + 1;
      memoryScans.set(dayKey, nextScansToday);
      effectiveMode = "memory";
    }
  } else {
    memoryScans.set(dayKey, nextScansToday);
    effectiveMode = "memory";
  }

  const usage = buildUsage(dayKey, nextScansToday, current.spendCentsToday, effectiveMode, config);
  let alarmTriggered: SpendAlarmLevel | null = null;

  if (usage.scanRatio >= config.warnRatio || usage.spendRatio >= config.warnRatio) {
    const reason =
      usage.spendRatio >= config.warnRatio
        ? `Daily spend crossed ${Math.round(config.warnRatio * 100)}% threshold ($${(usage.spendCentsToday / 100).toFixed(2)}/$${(config.dailySpendCapCents / 100).toFixed(2)}).`
        : `Daily scan volume crossed ${Math.round(config.warnRatio * 100)}% threshold (${usage.scansToday}/${config.dailyScanCap}).`;

    const emitted = await emitSpendAlarm(
      {
        level: "warning_80pct",
        dayKey,
        reason,
        scansToday: usage.scansToday,
        dailyScanCap: config.dailyScanCap,
        spendCentsToday: usage.spendCentsToday,
        dailySpendCapCents: config.dailySpendCapCents,
        scanId: options?.scanId,
      },
      config,
      redis,
      options
    );
    if (emitted) {
      alarmTriggered = "warning_80pct";
    }
  }

  return {
    allowed: true,
    statusCode: 200,
    retryAfterSeconds: 0,
    reason: null,
    usage,
    config,
    alarmTriggered,
  };
}

/**
 * Records actual scan cost (in cents) into today's global spend ledger and fires
 * 80% warning or 100% hard-cap alarms when crossed.
 */
export async function recordDailySpendCents(
  costCents: number,
  options?: SpendGuardOptions
): Promise<{ usage: DailySpendUsage; alarmTriggered: SpendAlarmLevel | null }> {
  const safeCost = Math.max(0, Math.round(costCents));
  const now = options?.now ?? new Date();
  const dayKey = getUtcDayKey(now);
  const config = getSpendGuardConfig(options?.env);
  const redis = resolveRedis(options);

  const current = await readDailyCounters(dayKey, redis);
  let nextSpendCents = current.spendCentsToday + safeCost;
  let effectiveMode: "upstash" | "memory" = current.mode;

  if (safeCost > 0) {
    if (redis) {
      try {
        nextSpendCents = await redis.incrby(spendCounterKey(dayKey), safeCost);
        await redis.expire(spendCounterKey(dayKey), DAILY_COUNTER_TTL_SECONDS);
        effectiveMode = "upstash";
      } catch {
        nextSpendCents = (memorySpendCents.get(dayKey) ?? current.spendCentsToday) + safeCost;
        memorySpendCents.set(dayKey, nextSpendCents);
        effectiveMode = "memory";
      }
    } else {
      memorySpendCents.set(dayKey, nextSpendCents);
      effectiveMode = "memory";
    }
  }

  const usage = buildUsage(dayKey, current.scansToday, nextSpendCents, effectiveMode, config);
  let alarmTriggered: SpendAlarmLevel | null = null;

  if (usage.spendCentsToday >= config.dailySpendCapCents) {
    const reason = `Global daily AI spend ceiling ($${(config.dailySpendCapCents / 100).toFixed(2)}) reached for ${dayKey}.`;
    const emitted = await emitSpendAlarm(
      {
        level: "hard_cap_100pct",
        dayKey,
        reason,
        scansToday: usage.scansToday,
        dailyScanCap: config.dailyScanCap,
        spendCentsToday: usage.spendCentsToday,
        dailySpendCapCents: config.dailySpendCapCents,
        scanId: options?.scanId,
      },
      config,
      redis,
      options
    );
    if (emitted) {
      alarmTriggered = "hard_cap_100pct";
    }
  } else if (usage.spendRatio >= config.warnRatio) {
    const reason = `Daily spend crossed ${Math.round(config.warnRatio * 100)}% threshold ($${(usage.spendCentsToday / 100).toFixed(2)}/$${(config.dailySpendCapCents / 100).toFixed(2)}).`;
    const emitted = await emitSpendAlarm(
      {
        level: "warning_80pct",
        dayKey,
        reason,
        scansToday: usage.scansToday,
        dailyScanCap: config.dailyScanCap,
        spendCentsToday: usage.spendCentsToday,
        dailySpendCapCents: config.dailySpendCapCents,
        scanId: options?.scanId,
      },
      config,
      redis,
      options
    );
    if (emitted) {
      alarmTriggered = "warning_80pct";
    }
  }

  return { usage, alarmTriggered };
}
