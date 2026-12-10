import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  vehicle: { findMany: vi.fn() },
  follow: { count: vi.fn(), findFirst: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/read-url", () => ({ resolveNullableReadUrl: vi.fn(async () => null) }));

import { loadUserProfile } from "./user-profile";

const profileUser = { id: "owner", name: "Owner", email: "o@example.com", image: null, avatarKey: null, profile: null, bannedAt: null, role: "USER" };

describe("loadUserProfile vehicle counts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.vehicle.findMany.mockResolvedValue([]);
    db.follow.count.mockResolvedValue(0);
    db.follow.findFirst.mockResolvedValue(null);
  });

  it("does not count moderator-hidden events and photos for other viewers", async () => {
    db.user.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) =>
      where.id === "owner" ? profileUser : { id: "stranger", role: "USER" },
    );
    await loadUserProfile("owner", "stranger");
    expect(db.vehicle.findMany.mock.lastCall![0].include._count).toEqual({
      select: { events: { where: { hiddenAt: null } }, photos: { where: { hiddenAt: null } } },
    });
  });

  it("counts everything for the owner, who can see hidden content", async () => {
    db.user.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) =>
      where.id === "owner" ? profileUser : { id: "owner", role: "USER" },
    );
    await loadUserProfile("owner", "owner");
    expect(db.vehicle.findMany.mock.lastCall![0].include._count).toEqual({ select: { events: true, photos: true } });
  });
});
