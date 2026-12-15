import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  checkAndReserveDailyScanSlot,
  getDailySpendStatus,
  recordDailySpendCents,
  resetInMemorySpendGuard,
  type SpendAlarmEvent,
  type SpendGuardRedisLike,
} from "./spendGuard";

describe("Global Daily Scan Cap & Spend Alarm Guardrails", () => {
  const fixedNow = new Date("2026-12-14T18:00:00.000Z");

  beforeEach(() => {
    resetInMemorySpendGuard();
  });

  it("enforces daily scan cap (429 + Retry-After) and fires deduplicated 80% warning & 100% alarm", async () => {
    const alarms: SpendAlarmEvent[] = [];
    const webhookPayloads: unknown[] = [];
    const mockFetch = vi.fn().mockImplementation(async (_url: string, init?: RequestInit) => {
      webhookPayloads.push(JSON.parse(String(init?.body ?? "{}")));
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const opts = {
      now: fixedNow,
      redis: null,
      env: {
        GLOBAL_DAILY_SCAN_CAP: "5",
        GLOBAL_DAILY_SPEND_CAP_CENTS: "7000",
        SPEND_ALERT_WARN_RATIO: "0.8",
        SPEND_ALERT_WEBHOOK_URL: "https://alerts.example.com/spend",
      },
      fetchImpl: mockFetch as unknown as typeof fetch,
      onAlarm: (ev: SpendAlarmEvent) => {
        alarms.push(ev);
      },
    };

    // Scans 1..3: allowed, below 80%
    for (let i = 1; i <= 3; i += 1) {
      const res = await checkAndReserveDailyScanSlot(opts);
      expect(res.allowed).toBe(true);
      expect(res.usage.scansToday).toBe(i);
      expect(res.alarmTriggered).toBeNull();
    }
    expect(alarms).toHaveLength(0);

    // Scan 4 (4/5 = 80%): allowed + triggers 80% warning once
    const fourth = await checkAndReserveDailyScanSlot(opts);
    expect(fourth.allowed).toBe(true);
    expect(fourth.alarmTriggered).toBe("warning_80pct");
    expect(alarms).toHaveLength(1);
    expect(alarms[0]!.level).toBe("warning_80pct");

    // Scan 5 (5/5 = 100%): allowed, warning already sent so not duplicated
    const fifth = await checkAndReserveDailyScanSlot(opts);
    expect(fifth.allowed).toBe(true);
    expect(fifth.alarmTriggered).toBeNull();

    // Scan 6: hard blocked with 429 + Retry-After + 100% hard_cap alarm
    const sixth = await checkAndReserveDailyScanSlot(opts);
    expect(sixth.allowed).toBe(false);
    expect(sixth.statusCode).toBe(429);
    expect(sixth.retryAfterSeconds).toBe(6 * 3600);
    expect(sixth.alarmTriggered).toBe("hard_cap_100pct");
    expect(alarms).toHaveLength(2);
    expect(alarms[1]!.level).toBe("hard_cap_100pct");
    expect(webhookPayloads).toHaveLength(2);
  });

  it("enforces daily spend ceiling (503 + Retry-After) and tracks costCents via recordDailySpendCents", async () => {
    const alarms: SpendAlarmEvent[] = [];
    const env = {
      GLOBAL_DAILY_SCAN_CAP: "1000",
      GLOBAL_DAILY_SPEND_CAP_CENTS: "100",
      SPEND_ALERT_WARN_RATIO: "0.8",
    };

    const warnStep = await recordDailySpendCents(85, {
      now: fixedNow,
      redis: null,
      env,
      scanId: "scan-1",
      onAlarm: (ev) => {
        alarms.push(ev);
      },
    });
    expect(warnStep.usage.spendCentsToday).toBe(85);
    expect(warnStep.alarmTriggered).toBe("warning_80pct");

    const capStep = await recordDailySpendCents(20, {
      now: fixedNow,
      redis: null,
      env,
      scanId: "scan-2",
      onAlarm: (ev) => {
        alarms.push(ev);
      },
    });
    expect(capStep.usage.spendCentsToday).toBe(105);
    expect(capStep.alarmTriggered).toBe("hard_cap_100pct");

    const blocked = await checkAndReserveDailyScanSlot({
      now: fixedNow,
      redis: null,
      env,
    });
    expect(blocked.allowed).toBe(false);
    expect(blocked.statusCode).toBe(503);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect(blocked.reason).toContain("$1.00");

    const status = await getDailySpendStatus({ now: fixedNow, redis: null, env });
    expect(status.usage.spendCentsToday).toBe(105);
    expect(status.usage.mode).toBe("memory");
  });

  it("uses Upstash Redis counters when a Redis client is supplied", async () => {
    const store = new Map<string, number | string>();
    const fakeRedis: SpendGuardRedisLike = {
      async get<T = unknown>(key: string) {
        return (store.get(key) as T) ?? null;
      },
      async incr(key: string) {
        const next = Number(store.get(key) ?? 0) + 1;
        store.set(key, next);
        return next;
      },
      async incrby(key: string, amount: number) {
        const next = Number(store.get(key) ?? 0) + amount;
        store.set(key, next);
        return next;
      },
      async expire() {
        return 1;
      },
      async set(key: string, value: unknown, opts?: { nx?: boolean }) {
        if (opts?.nx && store.has(key)) return null;
        store.set(key, String(value));
        return "OK";
      },
    };

    const res = await checkAndReserveDailyScanSlot({
      now: fixedNow,
      redis: fakeRedis,
      env: { GLOBAL_DAILY_SCAN_CAP: "100", GLOBAL_DAILY_SPEND_CAP_CENTS: "7000" },
    });
    expect(res.allowed).toBe(true);
    expect(res.usage.mode).toBe("upstash");
    expect(res.usage.scansToday).toBe(1);
  });
});
