import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: vi.fn(), update: vi.fn() } } }));
vi.mock("@/lib/auth-tokens", () => ({ consumeToken: vi.fn() }));
vi.mock("bcryptjs", () => ({ default: { hash: vi.fn(async () => "new-hash") } }));

import { consumeToken } from "@/lib/auth-tokens";
import { prisma } from "@/lib/prisma";
import { resetRateLimits } from "@/lib/rate-limit";
import { POST } from "./route";

const TOKEN = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";

function request(body: unknown) {
  return new Request("http://localhost/api/auth/password/reset", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": "2.2.2.2" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/auth/password/reset", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await resetRateLimits();
  });

  it("rejects an invalid, expired or already used token (consumeToken returns null) with 400 and changes nothing", async () => {
    vi.mocked(consumeToken).mockResolvedValue(null);
    const response = await POST(request({ token: TOKEN, password: "NewPassw0rd!123" }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/invalid or has expired/);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("enforces the password policy before consuming the token", async () => {
    const response = await POST(request({ token: TOKEN, password: "short" }));
    expect(response.status).toBe(400);
    expect(consumeToken).not.toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("rejects a malformed token with 400", async () => {
    expect((await POST(request({ token: "x", password: "NewPassw0rd!123" }))).status).toBe(400);
  });

  it("rejects a banned or missing user with the same generic 400", async () => {
    vi.mocked(consumeToken).mockResolvedValue("a@example.com");
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({ id: "u1", bannedAt: new Date() } as never);
    expect((await POST(request({ token: TOKEN, password: "NewPassw0rd!123" }))).status).toBe(400);
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce(null);
    expect((await POST(request({ token: TOKEN, password: "NewPassw0rd!123" }))).status).toBe(400);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("on success stores the hash, revokes older sessions and marks the email verified", async () => {
    vi.mocked(consumeToken).mockResolvedValue("a@example.com");
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: "u1", bannedAt: null } as never);

    const response = await POST(request({ token: TOKEN, password: "NewPassw0rd!123" }));

    expect(response.status).toBe(200);
    expect(consumeToken).toHaveBeenCalledWith("reset", TOKEN);
    const arg = vi.mocked(prisma.user.update).mock.calls[0][0];
    expect(arg.where).toEqual({ id: "u1" });
    expect(arg.data.passwordHash).toBe("new-hash");
    expect(arg.data.sessionsValidAfter).toBeInstanceOf(Date);
    expect(arg.data.emailVerified).toBeInstanceOf(Date);
  });

  it("rate limits per IP with 429 and Retry-After", async () => {
    vi.mocked(consumeToken).mockResolvedValue(null);
    for (let i = 0; i < 20; i++) expect((await POST(request({ token: TOKEN, password: "NewPassw0rd!123" }))).status).toBe(400);
    const blocked = await POST(request({ token: TOKEN, password: "NewPassw0rd!123" }));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBeTruthy();
  });
});
