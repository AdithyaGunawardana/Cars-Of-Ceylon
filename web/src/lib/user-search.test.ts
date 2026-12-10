import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  vehicle: { groupBy: vi.fn() },
  follow: { groupBy: vi.fn() },
  $queryRaw: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/auth", () => ({ getAuthSession: vi.fn() }));
vi.mock("@/lib/read-url", () => ({ resolveNullableReadUrl: vi.fn(async (_key: string | null, url: string | null) => url) }));

import { BIO_PREVIEW_LENGTH, bioPreview, escapeLike, resolveSearchViewer, searchUsers, vehicleCountFilter } from "@/lib/user-search";

const row = { id: "u1", name: "Ann", email: "ann@example.com", image: null, avatarKey: null, profile: { bio: "hi" }, bannedAt: null };

describe("escapeLike", () => {
  it("escapes %, _ and backslash", () => {
    expect(escapeLike("50%_off\\x")).toBe("50\\%\\_off\\\\x");
    expect(escapeLike("plain")).toBe("plain");
  });
});

describe("bioPreview", () => {
  it("returns null for missing or non-string bios", () => {
    expect(bioPreview(null)).toBeNull();
    expect(bioPreview({})).toBeNull();
    expect(bioPreview({ bio: 5 })).toBeNull();
    expect(bioPreview({ bio: "   " })).toBeNull();
  });
  it("truncates to 160 characters", () => {
    expect(bioPreview({ bio: "short" })).toBe("short");
    const long = bioPreview({ bio: "x".repeat(400) })!;
    expect(long.length).toBe(BIO_PREVIEW_LENGTH);
    expect(long.endsWith("…")).toBe(true);
  });
});

describe("vehicleCountFilter", () => {
  const live = { visibility: "PUBLIC", deletedAt: null, hiddenAt: null };
  it("counts only live, public, unhidden vehicles of PUBLIC accounts for signed-out viewers", () => {
    expect(vehicleCountFilter(null)).toEqual({ ...live, createdBy: { profileVisibility: "PUBLIC" } });
  });
  it("adds the viewer's own and ACCEPTED-followed private accounts for signed-in viewers", () => {
    expect(vehicleCountFilter({ id: "v", moderator: false })).toEqual({
      ...live,
      createdBy: { OR: [{ profileVisibility: "PUBLIC" }, { id: "v" }, { followers: { some: { followerId: "v", status: "ACCEPTED" } } }] },
    });
  });
  it("keeps the moderator reach (every live, public, unhidden vehicle)", () => {
    expect(vehicleCountFilter({ id: "m", moderator: true })).toEqual(live);
  });
});

describe("resolveSearchViewer", () => {
  beforeEach(() => vi.clearAllMocks());
  it("is anonymous without a user id, for missing and for suspended accounts", async () => {
    expect(await resolveSearchViewer(null)).toBeNull();
    db.user.findUnique.mockResolvedValueOnce(null);
    expect(await resolveSearchViewer("x")).toBeNull();
    db.user.findUnique.mockResolvedValueOnce({ id: "m", role: "MODERATOR", bannedAt: new Date() });
    expect(await resolveSearchViewer("m")).toBeNull();
  });
  it("flags moderators and admins", async () => {
    db.user.findUnique.mockResolvedValueOnce({ id: "m", role: "ADMIN", bannedAt: null });
    expect(await resolveSearchViewer("m")).toEqual({ id: "m", moderator: true });
    db.user.findUnique.mockResolvedValueOnce({ id: "u", role: "USER", bannedAt: null });
    expect(await resolveSearchViewer("u")).toEqual({ id: "u", moderator: false });
  });
});

describe("searchUsers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.$queryRaw.mockResolvedValueOnce([row]).mockResolvedValueOnce([{ total: BigInt(41) }]);
    db.vehicle.groupBy.mockResolvedValue([{ createdByUserId: "u1", _count: { _all: 3 } }]);
    db.follow.groupBy.mockResolvedValue([{ followeeId: "u1", _count: { _all: 2 } }]);
  });

  it("never exposes email or ban state to non-moderators", async () => {
    const result = await searchUsers({ q: "an", page: 1, pageSize: 20 }, null);
    expect(result.items).toEqual([{ id: "u1", name: "Ann", image: null, bio: "hi", vehicleCount: 3, followerCount: 2 }]);
    expect(result.pagination).toEqual({ page: 1, pageSize: 20, total: 41, totalPages: 3 });
    expect(db.vehicle.groupBy.mock.lastCall![0].where).toEqual({ AND: [vehicleCountFilter(null), { createdByUserId: { in: ["u1"] } }] });
    // Followers are ACCEPTED follows only.
    expect(db.follow.groupBy.mock.lastCall![0].where).toEqual({ followeeId: { in: ["u1"] }, status: "ACCEPTED" });
  });

  it("adds email and banned for moderators", async () => {
    db.$queryRaw.mockReset().mockResolvedValueOnce([{ ...row, bannedAt: new Date() }]).mockResolvedValueOnce([{ total: BigInt(1) }]);
    const result = await searchUsers({ q: "an", page: 1, pageSize: 20 }, { id: "m", moderator: true });
    expect(result.items[0]).toMatchObject({ email: "ann@example.com", banned: true });
  });

  it("skips count queries when nothing matched", async () => {
    db.$queryRaw.mockReset().mockResolvedValueOnce([]).mockResolvedValueOnce([{ total: BigInt(0) }]);
    const result = await searchUsers({ q: "zz", page: 1, pageSize: 20 }, null);
    expect(result).toEqual({ items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } });
    expect(db.vehicle.groupBy).not.toHaveBeenCalled();
  });
});
