import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  RATE_LIMIT_BREAKER_COOLDOWN_MS,
  RATE_LIMIT_BREAKER_FAILURE_THRESHOLD,
  createRateLimitStore,
  getClientIp,
  getRateLimitBreakerStatus,
  getRateLimitStore,
  rateLimit,
  resetRateLimits,
  resolveRateLimitStoreName,
  setRateLimitStore,
  deleteRateLimitsByPrefix,
  type RateLimitStore,
} from "@/lib/rate-limit";
import { MemoryRateLimitStore } from "@/lib/rate-limit-store";

describe("rateLimit", () => {
  beforeEach(async () => {
    await resetRateLimits();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("allows up to the limit then blocks with a retry hint", async () => {
    for (let i = 0; i < 3; i += 1) {
      expect((await rateLimit("k", 3, 1000)).allowed).toBe(true);
    }
    const blocked = await rateLimit("k", 3, 1000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("reports the remaining budget", async () => {
    expect((await rateLimit("k", 3, 1000)).remaining).toBe(2);
    expect((await rateLimit("k", 3, 1000)).remaining).toBe(1);
    expect((await rateLimit("k", 3, 1000)).remaining).toBe(0);
  });

  it("tracks keys independently", async () => {
    await rateLimit("a", 1, 1000);
    expect((await rateLimit("a", 1, 1000)).allowed).toBe(false);
    expect((await rateLimit("b", 1, 1000)).allowed).toBe(true);
  });

  it("resets after the window passes", async () => {
    await rateLimit("k", 1, 1000);
    expect((await rateLimit("k", 1, 1000)).allowed).toBe(false);
    vi.advanceTimersByTime(1001);
    expect((await rateLimit("k", 1, 1000)).allowed).toBe(true);
  });
});

describe("getClientIp", () => {
  it("uses first x-forwarded-for entry, then x-real-ip, then unknown", () => {
    expect(getClientIp(new Headers({ "x-forwarded-for": "1.1.1.1, 2.2.2.2" }))).toBe("1.1.1.1");
    expect(getClientIp(new Headers({ "x-real-ip": "3.3.3.3" }))).toBe("3.3.3.3");
    expect(getClientIp(new Headers())).toBe("unknown");
  });
});

describe("MemoryRateLimitStore (store interface)", () => {
  it("starts a window at 1 and increments within it", async () => {
    const store = new MemoryRateLimitStore();
    expect(await store.hit("k", 1000, 5000)).toEqual({ count: 1, resetAt: 6000 });
    expect(await store.hit("k", 1000, 5500)).toEqual({ count: 2, resetAt: 6000 });
  });

  it("starts a new window once resetAt has passed", async () => {
    const store = new MemoryRateLimitStore();
    await store.hit("k", 1000, 5000);
    expect(await store.hit("k", 1000, 6000)).toEqual({ count: 1, resetAt: 7000 });
  });

  it("purges only expired windows", async () => {
    const store = new MemoryRateLimitStore();
    await store.hit("old", 1000, 5000);
    await store.hit("live", 10_000, 5000);
    expect(await store.purgeExpired(7000)).toBe(1);
    expect((await store.hit("live", 10_000, 7000)).count).toBe(2);
    expect((await store.hit("old", 1000, 7000)).count).toBe(1);
  });

  it("clears everything on reset", async () => {
    const store = new MemoryRateLimitStore();
    await store.hit("k", 1000, 5000);
    await store.reset();
    expect((await store.hit("k", 1000, 5000)).count).toBe(1);
  });
});

describe("store selection", () => {
  afterEach(() => {
    setRateLimitStore(null);
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("defaults to the memory store and accepts known names case-insensitively", () => {
    expect(resolveRateLimitStoreName(undefined)).toBe("memory");
    expect(resolveRateLimitStoreName("")).toBe("memory");
    expect(resolveRateLimitStoreName(" Postgres ")).toBe("postgres");
    expect(createRateLimitStore("memory")).toBe(getRateLimitStore());
  });

  it("rejects unknown store names", () => {
    expect(() => resolveRateLimitStoreName("redis")).toThrow(/Unknown RATE_LIMIT_STORE "redis"/);
  });

  it("reads RATE_LIMIT_STORE at use time", () => {
    vi.stubEnv("RATE_LIMIT_STORE", "postgres");
    const store = getRateLimitStore();
    expect(store).not.toBe(createRateLimitStore("memory"));
    expect(getRateLimitStore()).toBe(store);
    vi.stubEnv("RATE_LIMIT_STORE", "memory");
    expect(getRateLimitStore()).toBe(createRateLimitStore("memory"));
  });

  it("drives allow/deny from whatever the injected store reports", async () => {
    const hit = vi.fn<RateLimitStore["hit"]>();
    setRateLimitStore({ hit, reset: vi.fn(), purgeExpired: vi.fn(), deleteByPrefix: vi.fn() });

    hit.mockResolvedValueOnce({ count: 1, resetAt: Date.now() + 1000 });
    expect(await rateLimit("k", 2, 1000)).toEqual({ allowed: true, remaining: 1, retryAfterSeconds: 0 });

    hit.mockResolvedValueOnce({ count: 2, resetAt: Date.now() + 1000 });
    expect(await rateLimit("k", 2, 1000)).toEqual({ allowed: true, remaining: 0, retryAfterSeconds: 0 });

    hit.mockResolvedValueOnce({ count: 3, resetAt: Date.now() + 4200 });
    const blocked = await rateLimit("k", 2, 1000);
    expect(blocked).toMatchObject({ allowed: false, remaining: 0 });
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(4);
    expect(hit).toHaveBeenCalledWith("k", 1000, expect.any(Number));
  });

  it("falls back to per-instance counters when a shared store fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await resetRateLimits();
    setRateLimitStore({
      hit: vi.fn().mockRejectedValue(new Error("db down")),
      reset: vi.fn(),
      purgeExpired: vi.fn(),
      deleteByPrefix: vi.fn(),
    });

    expect((await rateLimit("fallback", 1, 1000)).allowed).toBe(true);
    expect((await rateLimit("fallback", 1, 1000)).allowed).toBe(false);
    await resetRateLimits();
  });
});

describe("circuit breaker around a shared store", () => {
  const silence = () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
  };

  beforeEach(async () => {
    await resetRateLimits();
    vi.useFakeTimers();
    silence();
  });

  afterEach(() => {
    setRateLimitStore(null);
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  function failingStore() {
    const hit = vi.fn<RateLimitStore["hit"]>().mockRejectedValue(new Error("db down"));
    setRateLimitStore({ hit, reset: vi.fn(), purgeExpired: vi.fn(), deleteByPrefix: vi.fn() });
    return hit;
  }

  it("skips the store while open, keeps throttling and logs the outage once", async () => {
    const hit = failingStore();
    const errors = vi.mocked(console.error);

    for (let i = 0; i < RATE_LIMIT_BREAKER_FAILURE_THRESHOLD; i += 1) await rateLimit("k", 100, 1000);
    expect(hit).toHaveBeenCalledTimes(RATE_LIMIT_BREAKER_FAILURE_THRESHOLD);
    expect(errors).toHaveBeenCalledTimes(1);

    for (let i = 0; i < 20; i += 1) await rateLimit("k", 100, 1000);
    expect(hit).toHaveBeenCalledTimes(RATE_LIMIT_BREAKER_FAILURE_THRESHOLD);
    expect(errors).toHaveBeenCalledTimes(1);

    // Throttling continues from the in-memory counters while the store is skipped.
    await rateLimit("tight", 1, 60_000);
    expect((await rateLimit("tight", 1, 60_000)).allowed).toBe(false);
  });

  it("probes after the cooldown and closes again on success", async () => {
    const hit = failingStore();
    for (let i = 0; i < RATE_LIMIT_BREAKER_FAILURE_THRESHOLD; i += 1) await rateLimit("k", 100, 1000);

    vi.advanceTimersByTime(RATE_LIMIT_BREAKER_COOLDOWN_MS);
    hit.mockResolvedValue({ count: 1, resetAt: Date.now() + 1000 });
    const callsBefore = hit.mock.calls.length;

    expect(await rateLimit("k", 100, 1000)).toEqual({ allowed: true, remaining: 99, retryAfterSeconds: 0 });
    expect(hit).toHaveBeenCalledTimes(callsBefore + 1);
    expect(vi.mocked(console.log)).toHaveBeenCalledTimes(1); // "recovered" logged once

    await rateLimit("k", 100, 1000);
    expect(hit).toHaveBeenCalledTimes(callsBefore + 2);
    expect(vi.mocked(console.log)).toHaveBeenCalledTimes(1);
  });

  it("stays open when the probe fails, without logging again", async () => {
    const hit = failingStore();
    for (let i = 0; i < RATE_LIMIT_BREAKER_FAILURE_THRESHOLD; i += 1) await rateLimit("k", 100, 1000);
    const errorsBefore = vi.mocked(console.error).mock.calls.length;

    vi.advanceTimersByTime(RATE_LIMIT_BREAKER_COOLDOWN_MS);
    await rateLimit("k", 100, 1000); // probe, fails
    expect(hit).toHaveBeenCalledTimes(RATE_LIMIT_BREAKER_FAILURE_THRESHOLD + 1);
    await rateLimit("k", 100, 1000); // skipped again
    expect(hit).toHaveBeenCalledTimes(RATE_LIMIT_BREAKER_FAILURE_THRESHOLD + 1);
    expect(vi.mocked(console.error)).toHaveBeenCalledTimes(errorsBefore);
  });

  it("never applies to the memory store", async () => {
    await resetRateLimits();
    for (let i = 0; i < RATE_LIMIT_BREAKER_FAILURE_THRESHOLD * 2; i += 1) await rateLimit("m", 1000, 1000);
    expect((await rateLimit("m", 1000, 1000)).allowed).toBe(true);
    expect(vi.mocked(console.error)).not.toHaveBeenCalled();
  });
  it("reports the breaker status read-only: memory has none, shared store is closed then open", async () => {
    setRateLimitStore(null);
    expect(getRateLimitBreakerStatus()).toEqual({ store: "memory", breaker: null });

    failingStore();
    expect(getRateLimitBreakerStatus()).toEqual({ store: "custom", breaker: "closed" });
    for (let i = 0; i < RATE_LIMIT_BREAKER_FAILURE_THRESHOLD; i += 1) await rateLimit("k", 100, 1000);
    expect(getRateLimitBreakerStatus()).toEqual({ store: "custom", breaker: "open" });
    vi.advanceTimersByTime(RATE_LIMIT_BREAKER_COOLDOWN_MS);
    expect(getRateLimitBreakerStatus()).toEqual({ store: "custom", breaker: "half-open" });
  });
});

describe("MemoryRateLimitStore.deleteByPrefix", () => {
  it("deletes only keys starting with the prefix and reports the count", async () => {
    const store = new MemoryRateLimitStore();
    await store.hit("login:a@x.com:1.1.1.1", 1000, 5000);
    await store.hit("login:a@x.com:2.2.2.2", 1000, 5000);
    await store.hit("login:ab@x.com:1.1.1.1", 1000, 5000);
    await store.hit("login:ip:1.1.1.1", 1000, 5000);
    expect(await store.deleteByPrefix("login:a@x.com:")).toBe(2);
    expect((await store.hit("login:a@x.com:1.1.1.1", 1000, 5000)).count).toBe(1);
    expect((await store.hit("login:ab@x.com:1.1.1.1", 1000, 5000)).count).toBe(2);
    expect((await store.hit("login:ip:1.1.1.1", 1000, 5000)).count).toBe(2);
  });
});

describe("deleteRateLimitsByPrefix", () => {
  beforeEach(async () => {
    await resetRateLimits();
  });
  afterEach(() => {
    setRateLimitStore(null);
    vi.restoreAllMocks();
  });

  it("clears matching counters in the memory store", async () => {
    await rateLimit("login:a@x.com:1.1.1.1", 1, 60_000);
    expect((await rateLimit("login:a@x.com:1.1.1.1", 1, 60_000)).allowed).toBe(false);
    expect(await deleteRateLimitsByPrefix("login:a@x.com:")).toBe(1);
    expect((await rateLimit("login:a@x.com:1.1.1.1", 1, 60_000)).allowed).toBe(true);
  });

  it("delegates to a shared store and never throws when it fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const deleteByPrefix = vi.fn<RateLimitStore["deleteByPrefix"]>().mockResolvedValueOnce(3).mockRejectedValueOnce(new Error("db down"));
    setRateLimitStore({ hit: vi.fn(), reset: vi.fn(), purgeExpired: vi.fn(), deleteByPrefix });
    expect(await deleteRateLimitsByPrefix("login:a@x.com:")).toBe(3);
    await expect(deleteRateLimitsByPrefix("login:a@x.com:")).resolves.toBe(0);
    expect(deleteByPrefix).toHaveBeenCalledTimes(2);
  });
});
