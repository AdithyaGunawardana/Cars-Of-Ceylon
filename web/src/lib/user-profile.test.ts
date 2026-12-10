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

function setup(viewer: { id: string; role: string } | null) {
  p.user.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) => (where.id === "t" ? target : viewer));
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
    setup({ id: "t", role: "USER" });
    const r = await loadUserProfile("t", "t");
    expect(r!.user.email).toBe("t@x.lk");
    expect(r!.user).not.toHaveProperty("bannedAt");
    expect(p.vehicle.findMany.mock.calls[0][0].where).toEqual({ createdByUserId: "t", deletedAt: null });
    expect(r!.relationship).toEqual({ isSelf: true, isFollowing: false });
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
    expect(r!.relationship).toEqual({ isSelf: false, isFollowing: true });
    expect(p.follow.findFirst).toHaveBeenCalledWith({ where: { followerId: "o", followeeId: "t" }, select: { status: true } });
  });

  it("does not report a PENDING follow request as following", async () => {
    setup({ id: "o", role: "USER" });
    p.follow.findFirst.mockResolvedValue({ status: "PENDING" });
    const r = await loadUserProfile("t", "o");
    expect(r!.relationship).toEqual({ isSelf: false, isFollowing: false });
  });
});
