import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    mobileRefreshToken: { findUnique: vi.fn(), updateMany: vi.fn(), create: vi.fn() },
  },
}));

import { prisma } from "@/lib/prisma";
import { rotateRefreshToken } from "./mobile-tokens";

const familyStartedAt = new Date(Date.now() - 60_000);
const record = {
  id: "t1",
  userId: "u1",
  familyId: "f1",
  deviceName: null,
  familyStartedAt,
  expiresAt: new Date(Date.now() + 86_400_000),
  usedAt: null,
  revokedAt: null,
};
const dbUser = { id: "u1", name: "A", email: "a@example.com", image: null, role: "USER", bannedAt: null };

describe("rotateRefreshToken", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.AUTH_SECRET = "test-secret-test-secret-test-secret";
    vi.mocked(prisma.mobileRefreshToken.findUnique).mockResolvedValue(record as never);
    vi.mocked(prisma.mobileRefreshToken.updateMany).mockResolvedValue({ count: 1 } as never);
  });

  it("issues a pair when nothing signed the account out", async () => {
    vi.mocked(prisma.user.findUnique).mockImplementation((async (args: { select: Record<string, boolean> }) =>
      args.select.sessionsValidAfter ? { sessionsValidAfter: null } : dbUser) as never);

    const result = await rotateRefreshToken("a-presented-refresh-token-value");
    expect(result.ok).toBe(true);
    expect(prisma.mobileRefreshToken.create).toHaveBeenCalledTimes(1);
  });

  it("issues no access token when a password change lands between the check and the new token", async () => {
    let signedOut = false;
    vi.mocked(prisma.user.findUnique).mockImplementation((async (args: { select: Record<string, boolean> }) =>
      args.select.sessionsValidAfter ? { sessionsValidAfter: signedOut ? new Date() : null } : dbUser) as never);
    // The password change commits (and sweeps tokens that already exist) while the new token is being created.
    vi.mocked(prisma.mobileRefreshToken.create).mockImplementation((async () => {
      signedOut = true;
      return {};
    }) as never);

    const result = await rotateRefreshToken("a-presented-refresh-token-value");

    expect(result).toEqual({ ok: false, reason: "invalid" });
    // The family, including the token just created, is revoked.
    expect(prisma.mobileRefreshToken.updateMany).toHaveBeenLastCalledWith({
      where: { familyId: "f1", revokedAt: null },
      data: { revokedAt: expect.any(Date) },
    });
  });
});
