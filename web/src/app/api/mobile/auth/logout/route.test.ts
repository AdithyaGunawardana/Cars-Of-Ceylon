import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/mobile-tokens", () => ({ revokeByRefreshToken: vi.fn(async () => undefined) }));

import { revokeByRefreshToken } from "@/lib/mobile-tokens";
import { resetRateLimits } from "@/lib/rate-limit";
import { POST } from "./route";

function request(ip = "203.0.113.9") {
  return new Request("http://localhost/api/mobile/auth/logout", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify({ refreshToken: "some-refresh-token-value" }),
  });
}

describe("POST /api/mobile/auth/logout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimits();
  });

  it("signs out with 204", async () => {
    expect((await POST(request())).status).toBe(204);
    expect(revokeByRefreshToken).toHaveBeenCalledWith("some-refresh-token-value");
  });

  it("answers 429 with Retry-After once the per-IP limit (120 per 15 min) is exceeded", async () => {
    for (let i = 0; i < 120; i++) expect((await POST(request())).status).toBe(204);

    const limited = await POST(request());
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(revokeByRefreshToken).toHaveBeenCalledTimes(120);

    // Another client is unaffected.
    expect((await POST(request("198.51.100.1"))).status).toBe(204);
  });
});
