import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: { user: { updateMany: vi.fn() } } }));
vi.mock("@/lib/auth-tokens", () => ({ consumeToken: vi.fn() }));

import { consumeToken } from "@/lib/auth-tokens";
import { prisma } from "@/lib/prisma";
import { resetRateLimits } from "@/lib/rate-limit";
import * as route from "./route";

const TOKEN = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

function request(body: unknown) {
  return new Request("http://localhost/api/auth/verify/confirm", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "3.3.3.3" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/auth/verify/confirm", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await resetRateLimits();
  });

  it("exports POST only (GET prefetchers cannot consume the token)", () => {
    expect(Object.keys(route).filter((key) => ["GET", "HEAD", "PUT", "PATCH", "DELETE"].includes(key))).toEqual([]);
    expect(typeof route.POST).toBe("function");
  });

  it("rejects an invalid, expired or used token with 400 and updates nothing", async () => {
    vi.mocked(consumeToken).mockResolvedValue(null);
    const response = await route.POST(request({ token: TOKEN }));
    expect(response.status).toBe(400);
    expect(prisma.user.updateMany).not.toHaveBeenCalled();
  });

  it("rejects a malformed body with 400 without consuming a token", async () => {
    expect((await route.POST(request({ token: "x" }))).status).toBe(400);
    expect(consumeToken).not.toHaveBeenCalled();
  });

  it("marks the email verified only where it is not yet verified", async () => {
    vi.mocked(consumeToken).mockResolvedValue("a@example.com");
    vi.mocked(prisma.user.updateMany).mockResolvedValue({ count: 1 });
    const response = await route.POST(request({ token: TOKEN }));
    expect(await response.json()).toEqual({ ok: true, alreadyVerified: false });
    expect(consumeToken).toHaveBeenCalledWith("verify", TOKEN);
    const arg = vi.mocked(prisma.user.updateMany).mock.calls[0][0]!;
    expect(arg.where).toEqual({ email: "a@example.com", emailVerified: null });
    expect(arg.data.emailVerified).toBeInstanceOf(Date);
  });

  it("reports alreadyVerified when no row was changed", async () => {
    vi.mocked(consumeToken).mockResolvedValue("a@example.com");
    vi.mocked(prisma.user.updateMany).mockResolvedValue({ count: 0 });
    expect(await (await route.POST(request({ token: TOKEN }))).json()).toEqual({ ok: true, alreadyVerified: true });
  });

  it("rate limits per IP with 429 and Retry-After", async () => {
    vi.mocked(consumeToken).mockResolvedValue(null);
    for (let i = 0; i < 30; i++) expect((await route.POST(request({ token: TOKEN }))).status).toBe(400);
    const blocked = await route.POST(request({ token: TOKEN }));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBeTruthy();
  });
});
