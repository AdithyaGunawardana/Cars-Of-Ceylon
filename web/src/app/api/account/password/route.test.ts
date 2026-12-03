import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api-auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-auth")>()),
  requireSession: vi.fn(async () => ({ ok: true, userId: "u1" })),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn(), update: vi.fn(), findUniqueOrThrow: vi.fn() },
    mobileRefreshToken: { updateMany: vi.fn() },
    $transaction: vi.fn(async () => [{}, {}, { email: "a@example.com" }]),
  },
}));
vi.mock("bcryptjs", () => ({ default: { compare: vi.fn(async () => true), hash: vi.fn(async () => "new-hash") } }));
vi.mock("@/lib/mobile-tokens", () => ({ issueSession: vi.fn() }));

import { issueSession } from "@/lib/mobile-tokens";
import { prisma } from "@/lib/prisma";
import { resetRateLimits } from "@/lib/rate-limit";
import { POST } from "./route";

function request(bearer: boolean) {
  return new Request("http://localhost/api/account/password", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(bearer ? { Authorization: "Bearer abc" } : {}) },
    body: JSON.stringify({ currentPassword: "OldPassw0rd!", newPassword: "NewPassw0rd!123" }),
  });
}

describe("POST /api/account/password (session issue)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetRateLimits();
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ passwordHash: "old-hash" } as never);
  });

  it("returns 403 Account suspended when the app cannot get a new session (banned user)", async () => {
    vi.mocked(issueSession).mockResolvedValue(null);

    const response = await POST(request(true));

    expect(response.status).toBe(403);
    expect((await response.json()).error).toBe("Account suspended");
  });

  it("returns the new session to the app", async () => {
    vi.mocked(issueSession).mockResolvedValue({ accessToken: "a" } as never);

    const response = await POST(request(true));

    expect(response.status).toBe(200);
    expect((await response.json()).session).toEqual({ accessToken: "a" });
  });
});
