import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

import { PostgresRateLimitStore } from "@/lib/rate-limit-postgres-store";

import type { PrismaClient } from "@prisma/client";
function db(rows: unknown[] = [{ count: 1, resetAt: BigInt(61_000) }]) {
  return { $queryRaw: vi.fn().mockResolvedValue(rows), $executeRaw: vi.fn().mockResolvedValue(3) } as unknown as PrismaClient & { $queryRaw: ReturnType<typeof vi.fn>; $executeRaw: ReturnType<typeof vi.fn> };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("PostgresRateLimitStore", () => {
  it("converts bigint row values to numbers", async () => {
    const store = new PostgresRateLimitStore(db());
    expect(await store.hit("k", 60_000, 1000)).toEqual({ count: 1, resetAt: 61_000 });
  });

  it("passes key, window end and now to the upsert", async () => {
    const d = db();
    await new PostgresRateLimitStore(d).hit("k", 60_000, 1000);
    const values = d.$queryRaw.mock.calls[0].slice(1);
    expect(values).toContain("k");
    expect(values).toContain(61_000);
    expect(values).toContain(1000);
  });

  it("throws when the upsert returns no row", async () => {
    await expect(new PostgresRateLimitStore(db([])).hit("k", 1, 1)).rejects.toThrow(/no row/);
  });

  it("purges expired rows at most once per interval", async () => {
    const d = db();
    const store = new PostgresRateLimitStore(d);
    await store.hit("k", 1000, 100_000);
    await store.hit("k", 1000, 100_500);
    await tick();
    expect(d.$executeRaw).toHaveBeenCalledTimes(1);
    await store.hit("k", 1000, 100_000 + 60_001);
    await tick();
    expect(d.$executeRaw).toHaveBeenCalledTimes(2);
  });

  it("a failing purge does not fail the hit", async () => {
    const d = db();
    d.$executeRaw.mockRejectedValue(new Error("boom"));
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(new PostgresRateLimitStore(d).hit("k", 1000, 100_000)).resolves.toBeTruthy();
    await tick();
    spy.mockRestore();
  });

  it("purgeExpired returns the deleted row count; reset allows an immediate purge again", async () => {
    const d = db();
    const store = new PostgresRateLimitStore(d);
    expect(await store.purgeExpired(5)).toBe(3);
    await store.hit("k", 1000, 100_000);
    await tick();
    await store.reset();
    d.$executeRaw.mockClear();
    await store.hit("k", 1000, 100_001);
    await tick();
    expect(d.$executeRaw).toHaveBeenCalledTimes(1);
  });
});

describe("PostgresRateLimitStore.deleteByPrefix", () => {
  it("passes an escaped LIKE pattern as a bound parameter and returns the row count", async () => {
    const d = db();
    expect(await new PostgresRateLimitStore(d).deleteByPrefix("login:a_b%c\\d:")).toBe(3);
    const values = d.$executeRaw.mock.calls[0].slice(1);
    expect(values).toEqual(["login:a\\_b\\%c\\\\d:%"]);
  });
});
