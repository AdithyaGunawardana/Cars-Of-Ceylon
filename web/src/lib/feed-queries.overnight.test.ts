import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    follow: { findMany: vi.fn() },
    user: { findUnique: vi.fn() },
    vehicle: { findMany: vi.fn(), count: vi.fn() },
    vehicleEvent: { findMany: vi.fn(), count: vi.fn() },
    vehiclePhoto: { findMany: vi.fn(), count: vi.fn() },
  },
}));
vi.mock("@/lib/read-url", () => ({ withReadUrls: vi.fn(async (rows: unknown[]) => rows) }));

import { prisma } from "@/lib/prisma";
import { listFollowFeed } from "./feed-queries";

// What viewer u1 (a regular user) may see in lists: PUBLIC vehicles of PUBLIC accounts, of their own account, or of
// accounts they follow with an ACCEPTED follow (lib/visibility.ts).
const PUBLIC = {
  visibility: "PUBLIC",
  deletedAt: null,
  hiddenAt: null,
  createdBy: {
    OR: [
      { profileVisibility: "PUBLIC" },
      { id: "u1" },
      { followers: { some: { followerId: "u1", status: "ACCEPTED" } } },
    ],
  },
};

describe("listFollowFeed", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(prisma.vehicle.findMany).mockResolvedValue([]);
    vi.mocked(prisma.vehicleEvent.findMany).mockResolvedValue([]);
    vi.mocked(prisma.vehiclePhoto.findMany).mockResolvedValue([]);
    vi.mocked(prisma.vehicle.count).mockResolvedValue(0);
    vi.mocked(prisma.vehicleEvent.count).mockResolvedValue(0);
    vi.mocked(prisma.vehiclePhoto.count).mockResolvedValue(0);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: "u1", role: "USER" } as never);
  });

  it("returns an empty feed without querying content when the user follows nobody", async () => {
    vi.mocked(prisma.follow.findMany).mockResolvedValue([]);
    const result = await listFollowFeed("u1", 1, 20);
    expect(result).toEqual({ items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 }, followingCount: 0 });
    expect(prisma.vehicle.findMany).not.toHaveBeenCalled();
  });

  it("restricts to followed authors and excludes private, deleted, hidden content and banned authors", async () => {
    vi.mocked(prisma.follow.findMany).mockResolvedValue([{ followeeId: "a" }, { followeeId: "b" }] as never);

    await listFollowFeed("u1", 2, 10);

    // PENDING follow requests never feed the feed.
    expect(prisma.follow.findMany).toHaveBeenCalledWith({ where: { followerId: "u1", status: "ACCEPTED" }, select: { followeeId: true } });
    const authors = { in: ["a", "b"] };

    const vehicleWhere = vi.mocked(prisma.vehicle.findMany).mock.calls[0][0]!;
    expect(vehicleWhere.where).toEqual({ AND: [PUBLIC, { createdByUserId: authors, createdBy: { bannedAt: null } }] });
    expect(vehicleWhere.take).toBe(20);

    const eventWhere = vi.mocked(prisma.vehicleEvent.findMany).mock.calls[0][0]!;
    expect(eventWhere.where).toEqual({
      userId: authors,
      hiddenAt: null,
      type: { not: "CREATED" },
      vehicle: PUBLIC,
      user: { bannedAt: null },
    });

    const photoWhere = vi.mocked(prisma.vehiclePhoto.findMany).mock.calls[0][0]!;
    expect(photoWhere.where).toEqual({ userId: authors, hiddenAt: null, vehicle: PUBLIC, user: { bannedAt: null } });

    // Totals use the same filters as the lists.
    expect(vi.mocked(prisma.vehicle.count).mock.calls[0][0]!.where).toEqual(vehicleWhere.where);
    expect(vi.mocked(prisma.vehicleEvent.count).mock.calls[0][0]!.where).toEqual(eventWhere.where);
    expect(vi.mocked(prisma.vehiclePhoto.count).mock.calls[0][0]!.where).toEqual(photoWhere.where);
  });

  it("merges the sources newest first and slices the requested page", async () => {
    vi.mocked(prisma.follow.findMany).mockResolvedValue([{ followeeId: "a" }] as never);
    const actor = { id: "a", name: "A" };
    const vehicle = { id: "v1", manufacturer: "Toyota", model: "Aqua", year: 2015 };
    vi.mocked(prisma.vehicle.findMany).mockResolvedValue([{ ...vehicle, createdAt: new Date("2026-01-01"), createdBy: actor }] as never);
    vi.mocked(prisma.vehicleEvent.findMany).mockResolvedValue([
      { id: "e1", title: "Service", type: "SERVICE", createdAt: new Date("2026-03-01"), user: actor, vehicle },
    ] as never);
    vi.mocked(prisma.vehiclePhoto.findMany).mockResolvedValue([
      { id: "p1", url: "u", storageKey: "k", caption: null, createdAt: new Date("2026-02-01"), user: actor, vehicle },
    ] as never);
    vi.mocked(prisma.vehicle.count).mockResolvedValue(1);
    vi.mocked(prisma.vehicleEvent.count).mockResolvedValue(1);
    vi.mocked(prisma.vehiclePhoto.count).mockResolvedValue(1);

    const result = await listFollowFeed("u1", 1, 2);

    expect(result.items.map((item) => item.kind)).toEqual(["EVENT", "PHOTO"]);
    expect(result.pagination).toMatchObject({ page: 1, pageSize: 2, total: 3, totalPages: 2 });
    expect(result.followingCount).toBe(1);
  });
});
