import { beforeEach, describe, expect, it, vi } from "vitest";

const queryRaw = vi.fn();
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: (...args: unknown[]) => queryRaw(...args) } }));

const breakerStatus = vi.fn();
vi.mock("@/lib/rate-limit", () => ({ getRateLimitBreakerStatus: () => breakerStatus() }));

import { GET } from "@/app/api/health/route";

describe("GET /api/health", () => {
  beforeEach(() => {
    queryRaw.mockReset();
    breakerStatus.mockReset();
    breakerStatus.mockReturnValue({ store: "memory", breaker: null });
  });

  it("returns 200 ok when the database answers", async () => {
    queryRaw.mockResolvedValue([{ "?column?": 1 }]);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", rateLimit: { store: "memory", breaker: null, degraded: false } });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("reports a closed breaker on a shared store as not degraded", async () => {
    queryRaw.mockResolvedValue([{ "?column?": 1 }]);
    breakerStatus.mockReturnValue({ store: "postgres", breaker: "closed" });
    const res = await GET();
    expect(res.status).toBe(200);
    expect((await res.json()).rateLimit).toEqual({ store: "postgres", breaker: "closed", degraded: false });
  });

  it("reports an open breaker as degraded but keeps HTTP 200", async () => {
    queryRaw.mockResolvedValue([{ "?column?": 1 }]);
    breakerStatus.mockReturnValue({ store: "postgres", breaker: "open" });
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok", rateLimit: { store: "postgres", breaker: "open", degraded: true } });
  });

  it("returns 503 when the database query fails, without leaking the error", async () => {
    queryRaw.mockImplementation(async () => {
      throw new Error("connect ECONNREFUSED db-host-xyz");
    });
    const res = await GET();
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body).toEqual({ status: "unavailable" });
    expect(JSON.stringify(body)).not.toContain("db-host-xyz");
  });
});
