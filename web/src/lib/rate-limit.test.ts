import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createRateLimitStore,
  getClientIp,
  getRateLimitStore,
  rateLimit,
  resetRateLimits,
  resolveRateLimitStoreName,
  setRateLimitStore,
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
    setRateLimitStore({ hit, reset: vi.fn(), purgeExpired: vi.fn() });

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
    });

    expect((await rateLimit("fallback", 1, 1000)).allowed).toBe(true);
    expect((await rateLimit("fallback", 1, 1000)).allowed).toBe(false);
    await resetRateLimits();
  });
});
