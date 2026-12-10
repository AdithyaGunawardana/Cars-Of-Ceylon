import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    mobileRefreshToken: { findUnique: vi.fn(), updateMany: vi.fn(), create: vi.fn() },
  },
}));

import { prisma } from "@/lib/prisma";
import { issueSession, rotateRefreshToken, verifyAccessToken } from "./mobile-tokens";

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

  it("dates a refreshed access token from the device sign-in, so a password change committed after the last check still signs it out", async () => {
    // Both checks run before the password change commits, so the refresh succeeds and mints an access token.
    vi.mocked(prisma.user.findUnique).mockImplementation((async (args: { select: Record<string, boolean> }) =>
      args.select.sessionsValidAfter ? { sessionsValidAfter: null } : dbUser) as never);

    const result = await rotateRefreshToken("a-presented-refresh-token-value");
    expect(result.ok).toBe(true);
    const claims = (await verifyAccessToken((result as { ok: true; pair: { accessToken: string } }).pair.accessToken))!;

    // The password change then commits with a cutoff of "now"; requireSession compares that cutoff with the session
    // start (auth.ts passes claims.sessionStartedAt as issuedAt), which is the family start, so the token is rejected.
    const cutoff = Math.floor(Date.now() / 1000) * 1000;
    expect(claims.sessionStartedAt).toBe(Math.floor(familyStartedAt.getTime() / 1000) * 1000);
    expect(claims.sessionStartedAt).toBeLessThan(cutoff);
    expect(claims.issuedAt).toBeGreaterThanOrEqual(cutoff - 1000);
  });

  it("dates a new session's access token from its own start", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(dbUser as never);
    const before = Math.floor(Date.now() / 1000) * 1000;
    const pair = (await issueSession("u1"))!;
    const claims = (await verifyAccessToken(pair.accessToken))!;
    expect(claims.sessionStartedAt).toBeGreaterThanOrEqual(before);
    expect(claims.sessionStartedAt).toBeLessThanOrEqual(claims.issuedAt);
  });
});

const KEY = "avatars/u1/1-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.jpg";
const STORED = `https://cdn.example.com/bucket/${KEY}`;
const S3_ENV: Record<string, string> = {
  UPLOAD_S3_ENDPOINT: "https://storage.example.com",
  UPLOAD_S3_REGION: "us-east-1",
  UPLOAD_S3_BUCKET: "bucket",
  UPLOAD_S3_ACCESS_KEY_ID: "key",
  UPLOAD_S3_SECRET_ACCESS_KEY: "secret",
  UPLOAD_S3_PUBLIC_BASE_URL: "https://cdn.example.com/bucket",
};

describe("mobile token response user.image", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("AUTH_SECRET", "test-secret-test-secret-test-secret-1234");
    vi.stubEnv("NEXTAUTH_SECRET", "test-secret-test-secret-test-secret-1234");
    for (const [name, value] of Object.entries(S3_ENV)) vi.stubEnv(name, value);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: "u1",
      name: "Ann",
      email: "ann@example.com",
      image: STORED,
      avatarKey: KEY,
      role: "USER",
      bannedAt: null,
    } as never);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("public mode: returns the stored image URL unchanged", async () => {
    vi.stubEnv("UPLOAD_S3_READ_MODE", "");
    const pair = await issueSession("u1");
    expect(pair?.user.image).toBe(STORED);
  });

  it("signed mode: returns a presigned URL for the uploaded avatar", async () => {
    vi.stubEnv("UPLOAD_S3_READ_MODE", "signed");
    const pair = await issueSession("u1");
    expect(pair?.user.image).toContain("X-Amz-Signature=");
    expect(new URL(pair!.user.image!).pathname).toBe(`/bucket/${KEY}`);
  });
});
