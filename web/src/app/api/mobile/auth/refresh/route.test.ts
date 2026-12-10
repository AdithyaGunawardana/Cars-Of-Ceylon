import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/mobile-tokens", () => ({ rotateRefreshToken: vi.fn() }));

import { rotateRefreshToken } from "@/lib/mobile-tokens";
import { resetRateLimits } from "@/lib/rate-limit";
import { POST } from "./route";

const token = "refresh-token-value-0123456789";
const pair = {
  accessToken: "new.access.jwt",
  accessTokenExpiresAt: "2026-12-04T03:15:00.000Z",
  refreshToken: "rotated-refresh-token-0123456789",
  refreshTokenExpiresAt: "2027-01-04T03:00:00.000Z",
  user: { id: "user-1", name: "A", email: "a@example.com", image: null, role: "USER" as const },
};

function request(body: unknown, ip = "203.0.113.9") {
  return new Request("http://localhost/api/mobile/auth/refresh", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("POST /api/mobile/auth/refresh", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimits();
  });

  it("returns a rotated pair with no-store and a different refresh token", async () => {
    vi.mocked(rotateRefreshToken).mockResolvedValue({ ok: true, pair });
    const res = await POST(request({ refreshToken: token }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.json();
    expect(body).toEqual(pair);
    expect(Object.keys(body).sort()).toEqual(["accessToken", "accessTokenExpiresAt", "refreshToken", "refreshTokenExpiresAt", "user"]);
    expect(body.refreshToken).not.toBe(token);
    expect(rotateRefreshToken).toHaveBeenCalledWith(token);
  });

  it.each(["invalid", "reuse"] as const)("answers the same 401 for a %s token (unknown, expired, revoked or replayed)", async (reason) => {
    vi.mocked(rotateRefreshToken).mockResolvedValue({ ok: false, reason });
    const res = await POST(request({ refreshToken: token }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Session expired. Please sign in again." });
  });

  it("a replayed token is rejected on the second use", async () => {
    vi.mocked(rotateRefreshToken).mockResolvedValueOnce({ ok: true, pair }).mockResolvedValueOnce({ ok: false, reason: "reuse" });
    expect((await POST(request({ refreshToken: token }))).status).toBe(200);
    expect((await POST(request({ refreshToken: token }))).status).toBe(401);
  });

  it.each([
    ["non-JSON body", "nope"],
    ["missing token", {}],
    ["too short token", { refreshToken: "short" }],
    ["too long token", { refreshToken: "x".repeat(201) }],
    ["non-string token", { refreshToken: 12345678901234567890123 }],
  ])("answers 400 for %s", async (_name, body) => {
    const res = await POST(request(body));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid refresh request" });
    expect(rotateRefreshToken).not.toHaveBeenCalled();
  });

  it("answers 429 with Retry-After once the per-IP limit (120 per 15 min) is exceeded", async () => {
    vi.mocked(rotateRefreshToken).mockResolvedValue({ ok: true, pair });
    for (let i = 0; i < 120; i++) expect((await POST(request({ refreshToken: token }))).status).toBe(200);

    const limited = await POST(request({ refreshToken: token }));
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(rotateRefreshToken).toHaveBeenCalledTimes(120);
    expect((await POST(request({ refreshToken: token }, "198.51.100.1"))).status).toBe(200);
  });
});
