import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { PostgresRateLimitStore } from "@/lib/rate-limit-postgres-store";
import { rateLimit, resetRateLimits, setRateLimitStore } from "@/lib/rate-limit";
import { db } from "../support/harness";

// Exercises the shared store against the real test database (table created by the migration).
describe("PostgresRateLimitStore", () => {
  const store = new PostgresRateLimitStore();

  beforeEach(async () => {
    await store.reset();
  });

  afterAll(async () => {
    await store.reset();
    setRateLimitStore(null);
  });

  it("counts within a window and restarts it once resetAt has passed", async () => {
    expect(await store.hit("k", 1000, 10_000)).toEqual({ count: 1, resetAt: 11_000 });
    expect(await store.hit("k", 1000, 10_500)).toEqual({ count: 2, resetAt: 11_000 });
    expect(await store.hit("k", 1000, 11_000)).toEqual({ count: 1, resetAt: 12_000 });
  });

  it("keeps keys independent", async () => {
    await store.hit("a", 1000, 10_000);
    await store.hit("a", 1000, 10_000);
    expect((await store.hit("b", 1000, 10_000)).count).toBe(1);
  });

  it("does not lose increments under concurrent hits (atomic upsert)", async () => {
    const hits = await Promise.all(Array.from({ length: 25 }, () => store.hit("burst", 60_000, 10_000)));
    expect(hits.map((hit) => hit.count).sort((a, b) => a - b)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    expect(await db.rateLimitBucket.findUnique({ where: { key: "burst" } })).toMatchObject({ count: 25 });
  });

  it("restarts an expired window exactly once under concurrent hits", async () => {
    await store.hit("rollover", 1000, 10_000);
    // The window ended at 11_000; a burst arriving at 11_000 must reset it once and then keep counting.
    const other = new PostgresRateLimitStore();
    const hits = await Promise.all(
      Array.from({ length: 20 }, (_, i) => (i % 2 === 0 ? store : other).hit("rollover", 1000, 11_000)),
    );
    expect(hits.map((hit) => hit.count).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(new Set(hits.map((hit) => hit.resetAt))).toEqual(new Set([12_000]));
  });

  it("is shared between store instances, like two server instances", async () => {
    const other = new PostgresRateLimitStore();
    await store.hit("shared", 60_000, 10_000);
    expect((await other.hit("shared", 60_000, 10_100)).count).toBe(2);
  });

  it("purges expired rows only", async () => {
    await store.hit("old", 1000, 10_000);
    await store.hit("live", 100_000, 10_000);
    expect(await store.purgeExpired(20_000)).toBe(1);
    const keys = (await db.rateLimitBucket.findMany()).map((row) => row.key);
    expect(keys).toEqual(["live"]);
  });

  it("removes old rows as a side effect of writes", async () => {
    await store.hit("stale", 1000, 10_000);
    // Far enough ahead that the per-instance purge interval has elapsed.
    await store.hit("fresh", 1000, 200_000);
    await expect
      .poll(async () => (await db.rateLimitBucket.findMany()).map((row) => row.key), { timeout: 5000 })
      .toEqual(["fresh"]);
  });

  it("deletes by literal key prefix, treating LIKE wildcards as plain characters", async () => {
    for (const key of ["login:a_b@x.com:1.1.1.1", "login:a_b@x.com:2.2.2.2", "login:axb@x.com:1.1.1.1", "login:a%@x.com:1.1.1.1", "login:ip:1.1.1.1"]) {
      await store.hit(key, 60_000, 10_000);
    }
    expect(await store.deleteByPrefix("login:a_b@x.com:")).toBe(2);
    expect(await store.deleteByPrefix("login:a%")).toBe(1);
    const keys = (await db.rateLimitBucket.findMany()).map((row) => row.key).sort();
    expect(keys).toEqual(["login:axb@x.com:1.1.1.1", "login:ip:1.1.1.1"]);
  });

  it("backs rateLimit() end to end when selected", async () => {
    setRateLimitStore(store);
    try {
      await resetRateLimits();
      expect((await rateLimit("e2e", 2, 60_000)).allowed).toBe(true);
      expect((await rateLimit("e2e", 2, 60_000)).allowed).toBe(true);
      const blocked = await rateLimit("e2e", 2, 60_000);
      expect(blocked.allowed).toBe(false);
      expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    } finally {
      setRateLimitStore(null);
    }
  });
});
