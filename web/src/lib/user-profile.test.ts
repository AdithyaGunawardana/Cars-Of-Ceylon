import { beforeEach, describe, expect, it, vi } from "vitest";

const p = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  vehicle: { findMany: vi.fn() },
  follow: { count: vi.fn(), findFirst: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: p }));
vi.mock("@/lib/read-url", () => ({ resolveNullableReadUrl: async (_k: unknown, url: string | null) => url }));

import { loadUserProfile } from "@/lib/user-profile";

const target = { id: "t", name: "T", email: "t@x.lk", image: null, avatarKey: null, profile: null, bannedAt: new Date(0), role: "USER" };

function setup(viewer: { id: string; role: string } | null, profileUser: Record<string, unknown> = target) {
  p.user.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) => (where.id === "t" ? profileUser : viewer));
}

beforeEach(() => {
  vi.resetAllMocks();
  p.vehicle.findMany.mockResolvedValue([{ id: "v" }]);
  p.follow.count.mockResolvedValue(0);
  p.follow.findFirst.mockResolvedValue(null);
});

describe("loadUserProfile", () => {
  it("returns null for an unknown user", async () => {
    p.user.findUnique.mockResolvedValue(null);
    expect(await loadUserProfile("nope")).toBeNull();
  });

  it("anonymous viewers see no email, no ban/role, only public visible vehicles", async () => {
    setup(null);
    const r = await loadUserProfile("t");
    expect(r!.user.email).toBeNull();
    expect(r!.user).not.toHaveProperty("bannedAt");
    expect(r!.user).not.toHaveProperty("role");
    expect(p.vehicle.findMany.mock.calls[0][0].where).toEqual({
      AND: [{ visibility: "PUBLIC", deletedAt: null, hiddenAt: null, createdBy: { profileVisibility: "PUBLIC" } }, { createdByUserId: "t" }],
    });
  });

  it("the owner sees own email and private vehicles but no moderator fields", async () => {
    // `target` is suspended (for the moderator tests); a suspended viewer reads like a signed-out visitor, see below.
    setup({ id: "t", role: "USER" }, { ...target, bannedAt: null });
    const r = await loadUserProfile("t", "t");
    expect(r!.user.email).toBe("t@x.lk");
    expect(r!.user).not.toHaveProperty("bannedAt");
    expect(p.vehicle.findMany.mock.calls[0][0].where).toEqual({ createdByUserId: "t", deletedAt: null });
    expect(r!.relationship).toEqual({ isSelf: true, isFollowing: false, followStatus: "NONE" });
    expect(p.follow.findFirst).not.toHaveBeenCalled();
  });

  it("a moderator sees ban/role and private vehicles but not the email; an admin sees the email", async () => {
    setup({ id: "m", role: "MODERATOR" });
    const m = await loadUserProfile("t", "m");
    expect(m!.user.email).toBeNull();
    expect(m!.user).toHaveProperty("bannedAt");
    expect(m!.user).toHaveProperty("role", "USER");
    expect(p.vehicle.findMany.mock.calls[0][0].where).not.toHaveProperty("visibility");

    setup({ id: "a", role: "ADMIN" });
    expect((await loadUserProfile("t", "a"))!.user.email).toBe("t@x.lk");
  });

  it("reports following state for another viewer", async () => {
    setup({ id: "o", role: "USER" });
    p.follow.findFirst.mockResolvedValue({ status: "ACCEPTED" });
    const r = await loadUserProfile("t", "o");
    expect(r!.relationship).toEqual({ isSelf: false, isFollowing: true, followStatus: "ACCEPTED" });
    expect(p.follow.findFirst).toHaveBeenCalledWith({ where: { followerId: "o", followeeId: "t" }, select: { status: true } });
  });

  it("does not report a PENDING follow request as following", async () => {
    setup({ id: "o", role: "USER" });
    p.follow.findFirst.mockResolvedValue({ status: "PENDING" });
    const r = await loadUserProfile("t", "o");
    expect(r!.relationship).toEqual({ isSelf: false, isFollowing: false, followStatus: "PENDING" });
  });

  it("a suspended viewer (even the owner) reads the profile like a signed-out visitor", async () => {
    // The viewer row is the suspended `target` itself.
    setup(null);
    p.user.findUnique.mockImplementation(async () => ({ ...target, profileVisibility: "PRIVATE" }));
    const r = await loadUserProfile("t", "t");
    expect(r!.user.email).toBeNull();
    expect(r!.relationship.isSelf).toBe(false);
    expect(r).toMatchObject({ locked: true, vehicles: [] });
    expect(p.vehicle.findMany).not.toHaveBeenCalled();
  });

  it("a session issued before a password reset reads the profile like a signed-out visitor", async () => {
    const self = { ...target, bannedAt: null, sessionsValidAfter: new Date(2000) };
    setup(null, self);
    expect((await loadUserProfile("t", "t", 1000))!.user.email).toBeNull();
    expect((await loadUserProfile("t", "t", 3000))!.user.email).toBe("t@x.lk");
  });

  describe("locked profiles of PRIVATE accounts", () => {
    const privateTarget = { ...target, bannedAt: null, profileVisibility: "PRIVATE" };
    const setupPrivate = (viewer: { id: string; role: string } | null) =>
      p.user.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) => (where.id === "t" ? privateTarget : viewer));

    it("locks for anonymous, strangers and PENDING requesters: no vehicles query, vehicleCount 0, counts kept", async () => {
      p.follow.count.mockResolvedValueOnce(4).mockResolvedValueOnce(2);
      setupPrivate(null);
      const anon = await loadUserProfile("t");
      expect(anon).toMatchObject({ locked: true, vehicles: [], stats: { vehicleCount: 0, followerCount: 4, followingCount: 2 } });
      expect(anon!.user.profileVisibility).toBe("PRIVATE");
      expect(anon!.relationship.followStatus).toBe("NONE");

      for (const status of [null, { status: "PENDING" }]) {
        setupPrivate({ id: "o", role: "USER" });
        p.follow.findFirst.mockResolvedValue(status);
        const r = await loadUserProfile("t", "o");
        expect(r!.locked).toBe(true);
        expect(r!.vehicles).toEqual([]);
      }
      expect(p.vehicle.findMany).not.toHaveBeenCalled();
    });

    it("unlocks for an ACCEPTED follower, the owner and moderators", async () => {
      setupPrivate({ id: "o", role: "USER" });
      p.follow.findFirst.mockResolvedValue({ status: "ACCEPTED" });
      expect((await loadUserProfile("t", "o"))!.locked).toBe(false);
      for (const viewer of [{ id: "t", role: "USER" }, { id: "m", role: "MODERATOR" }, { id: "a", role: "ADMIN" }]) {
        setupPrivate(viewer);
        p.follow.findFirst.mockResolvedValue(null);
        expect((await loadUserProfile("t", viewer.id))!.locked).toBe(false);
      }
    });

    it("never locks a PUBLIC account", async () => {
      setupPrivate(null);
      p.user.findUnique.mockImplementation(async () => ({ ...target, profileVisibility: "PUBLIC" }));
      expect((await loadUserProfile("t"))!.locked).toBe(false);
    });
  });
});
