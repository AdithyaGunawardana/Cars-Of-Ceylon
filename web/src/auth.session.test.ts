import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getServerSession: vi.fn(),
  headerGet: vi.fn(),
  headersFn: vi.fn(),
  userFindUnique: vi.fn(),
  resolveNullableReadUrl: vi.fn(),
}));

vi.mock("next-auth", () => ({ getServerSession: mocks.getServerSession }));
vi.mock("next/headers", () => ({ headers: mocks.headersFn }));
vi.mock("@next-auth/prisma-adapter", () => ({ PrismaAdapter: () => ({}) }));
vi.mock("@/lib/credentials", () => ({ verifyCredentials: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: mocks.userFindUnique } } }));
vi.mock("@/lib/read-url", () => ({ resolveNullableReadUrl: mocks.resolveNullableReadUrl }));

import { getAuthSession } from "@/auth";
import { requireSession } from "@/lib/api-auth";
import { signAccessToken } from "@/lib/mobile-tokens";

const COOKIE_SESSION = { user: { id: "cookie-user", role: "USER" }, expires: "2099-01-01T00:00:00.000Z", issuedAt: 1000 };

function bearer(token: string) {
  mocks.headerGet.mockImplementation((name: string) => (name === "authorization" ? `Bearer ${token}` : null));
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useRealTimers();
  process.env.AUTH_SECRET = "test-secret-for-auth-session-tests";
  mocks.headersFn.mockResolvedValue({ get: mocks.headerGet });
  mocks.headerGet.mockReturnValue(null);
  mocks.getServerSession.mockResolvedValue(COOKIE_SESSION);
  mocks.resolveNullableReadUrl.mockImplementation(async (key: string | null, image: string | null) => (key ? `signed:${key}` : image));
  mocks.userFindUnique.mockResolvedValue({ name: "Nimal", email: "n@example.com", image: null, avatarKey: null });
});

describe("getAuthSession", () => {
  it("returns the NextAuth cookie session when there is no Authorization header (auth.ts:110-112)", async () => {
    await expect(getAuthSession()).resolves.toBe(COOKIE_SESSION);
    expect(mocks.userFindUnique).not.toHaveBeenCalled();
  });

  it("falls back to the cookie session when headers() throws outside a request scope (auth.ts:104-108)", async () => {
    mocks.headersFn.mockRejectedValue(new Error("outside request scope"));
    await expect(getAuthSession()).resolves.toBe(COOKIE_SESSION);
  });

  it("treats a non-Bearer Authorization header as absent and uses the cookie (mobile-tokens.ts:70 via auth.ts:111)", async () => {
    mocks.headerGet.mockReturnValue("Basic abc123");
    await expect(getAuthSession()).resolves.toBe(COOKIE_SESSION);
  });

  it("resolves a valid Bearer token to a session built from token claims and DB identity (auth.ts:119-127)", async () => {
    const { token, expiresAt } = await signAccessToken({ id: "mobile-user", role: "USER" });
    bearer(token);
    const session = await getAuthSession();
    expect(session).toMatchObject({
      user: { id: "mobile-user", role: "USER", name: "Nimal", email: "n@example.com", image: null },
      expires: expiresAt.toISOString(),
    });
    expect(typeof session?.issuedAt).toBe("number");
    expect(mocks.userFindUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { id: "mobile-user" } }));
    expect(mocks.getServerSession).not.toHaveBeenCalled();
  });

  it("propagates the role from the token claims (auth.ts:124)", async () => {
    for (const role of ["USER", "MODERATOR", "ADMIN"] as const) {
      const { token } = await signAccessToken({ id: "u1", role });
      bearer(token);
      expect((await getAuthSession())?.user.role).toBe(role);
    }
  });

  it("resolves the avatar through resolveNullableReadUrl (auth.ts:124)", async () => {
    mocks.userFindUnique.mockResolvedValue({ name: "A", email: "a@example.com", image: "old.png", avatarKey: "avatars/u1.jpg" });
    const { token } = await signAccessToken({ id: "u1", role: "USER" });
    bearer(token);
    expect((await getAuthSession())?.user.image).toBe("signed:avatars/u1.jpg");
    expect(mocks.resolveNullableReadUrl).toHaveBeenCalledWith("avatars/u1.jpg", "old.png");
  });

  it("returns null for a malformed Bearer token and never falls back to the cookie (auth.ts:114-116)", async () => {
    bearer("not-a-jwt");
    await expect(getAuthSession()).resolves.toBeNull();
    expect(mocks.getServerSession).not.toHaveBeenCalled();
  });

  it("returns null for an expired Bearer token even when a valid cookie session exists (auth.ts:114-116)", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00Z"));
    const { token } = await signAccessToken({ id: "u1", role: "USER" });
    vi.setSystemTime(new Date("2026-01-01T00:20:00Z"));
    bearer(token);
    await expect(getAuthSession()).resolves.toBeNull();
    expect(mocks.getServerSession).not.toHaveBeenCalled();
  });

  it("returns null for a token signed with a different secret (mobile-tokens.ts:56)", async () => {
    const { token } = await signAccessToken({ id: "u1", role: "USER" });
    process.env.AUTH_SECRET = "a-different-secret";
    bearer(token);
    await expect(getAuthSession()).resolves.toBeNull();
  });

  it("prefers a valid Bearer token over a present cookie session (auth.ts:110-127)", async () => {
    const { token } = await signAccessToken({ id: "mobile-user", role: "ADMIN" });
    bearer(token);
    const session = await getAuthSession();
    expect(session?.user.id).toBe("mobile-user");
    expect(mocks.getServerSession).not.toHaveBeenCalled();
  });

  it("returns null when the token's user no longer exists (auth.ts:120-122)", async () => {
    mocks.userFindUnique.mockResolvedValue(null);
    const { token } = await signAccessToken({ id: "gone", role: "USER" });
    bearer(token);
    await expect(getAuthSession()).resolves.toBeNull();
  });

  it("exposes issuedAt as the session start (sst) when the token carries one (auth.ts:128, mobile-tokens.ts:60)", async () => {
    const started = new Date(Date.now() - 3600_000);
    const { token } = await signAccessToken({ id: "u1", role: "USER" }, started);
    bearer(token);
    expect((await getAuthSession())?.issuedAt).toBe(Math.floor(started.getTime() / 1000) * 1000);
  });

  it("falls back to the mint time for issuedAt when the token has no sst (auth.ts:128, mobile-tokens.ts:60)", async () => {
    const { token } = await signAccessToken({ id: "u1", role: "USER" });
    bearer(token);
    expect((await getAuthSession())?.issuedAt).toBeGreaterThan(Date.now() - 5000);
  });
});

// Bans and sessionsValidAfter are enforced by requireSession (api-auth.ts:20-33) on top of getAuthSession.
describe("requireSession with a Bearer session", () => {
  function accountLookups(account: { bannedAt: Date | null; sessionsValidAfter: Date | null } | null) {
    mocks.userFindUnique.mockImplementation(async (args: { select: Record<string, boolean> }) =>
      "bannedAt" in args.select ? account : { name: "N", email: "n@example.com", image: null, avatarKey: null },
    );
  }

  it("allows an active user (api-auth.ts:34)", async () => {
    accountLookups({ bannedAt: null, sessionsValidAfter: null });
    const { token } = await signAccessToken({ id: "u1", role: "USER" });
    bearer(token);
    await expect(requireSession()).resolves.toEqual({ ok: true, userId: "u1" });
  });

  it("returns 403 for a banned user (api-auth.ts:31-33)", async () => {
    accountLookups({ bannedAt: new Date(), sessionsValidAfter: null });
    const { token } = await signAccessToken({ id: "u1", role: "USER" });
    bearer(token);
    const guard = await requireSession();
    expect(guard.ok).toBe(false);
    if (!guard.ok) expect(guard.response.status).toBe(403);
  });

  it("returns 401 when the token's session started before sessionsValidAfter (api-auth.ts:28-30, T80 race fix)", async () => {
    const started = new Date(Date.now() - 3600_000);
    accountLookups({ bannedAt: null, sessionsValidAfter: new Date(Date.now() - 60_000) });
    // A refresh in flight during a password change mints a fresh token that still carries the old session start.
    const { token } = await signAccessToken({ id: "u1", role: "USER" }, started);
    bearer(token);
    const guard = await requireSession();
    expect(guard.ok).toBe(false);
    if (!guard.ok) expect(guard.response.status).toBe(401);
  });

  it("allows a token whose session started after sessionsValidAfter (api-auth.ts:28)", async () => {
    accountLookups({ bannedAt: null, sessionsValidAfter: new Date(Date.now() - 3600_000) });
    const { token } = await signAccessToken({ id: "u1", role: "USER" }, new Date(Date.now() - 60_000));
    bearer(token);
    await expect(requireSession()).resolves.toEqual({ ok: true, userId: "u1" });
  });

  it("returns 401 when no session resolves (api-auth.ts:17-19)", async () => {
    bearer("garbage");
    const guard = await requireSession();
    expect(guard.ok).toBe(false);
    if (!guard.ok) expect(guard.response.status).toBe(401);
  });
});
