import { beforeEach, describe, expect, it, vi } from "vitest";

const p = vi.hoisted(() => ({
  follow: { findMany: vi.fn() },
  user: { findUnique: vi.fn() },
  vehicle: { findMany: vi.fn(), count: vi.fn() },
  vehicleEvent: { findMany: vi.fn(), count: vi.fn() },
  vehiclePhoto: { findMany: vi.fn(), count: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: p }));
vi.mock("@/lib/read-url", () => ({ withReadUrls: async (x: unknown[]) => x }));

import { listFollowFeed } from "@/lib/feed-queries";

const veh = { id: "v1", manufacturer: "Toyota", model: "Hilux", year: 1990 };
const actor = { id: "u1", name: "A" };

beforeEach(() => {
  vi.resetAllMocks();
  p.vehicle.findMany.mockResolvedValue([]);
  p.vehicleEvent.findMany.mockResolvedValue([]);
  p.vehiclePhoto.findMany.mockResolvedValue([]);
  p.vehicle.count.mockResolvedValue(0);
  p.vehicleEvent.count.mockResolvedValue(0);
  p.vehiclePhoto.count.mockResolvedValue(0);
  p.user.findUnique.mockResolvedValue({ id: "me", role: "USER" });
});

describe("listFollowFeed", () => {
  it("returns an empty feed without querying content when following nobody", async () => {
    p.follow.findMany.mockResolvedValue([]);
    const out = await listFollowFeed("me", 1, 10);
    expect(out).toEqual({ items: [], pagination: { page: 1, pageSize: 10, total: 0, totalPages: 0 }, followingCount: 0 });
    expect(p.vehicle.findMany).not.toHaveBeenCalled();
  });

  it("restricts every source to followed, non-banned authors and publicly viewable vehicles", async () => {
    p.follow.findMany.mockResolvedValue([{ followeeId: "u1" }, { followeeId: "u2" }]);
    await listFollowFeed("me", 2, 5);
    const author = { in: ["u1", "u2"] };
    const pub = {
      visibility: "PUBLIC",
      deletedAt: null,
      hiddenAt: null,
      createdBy: { OR: [{ profileVisibility: "PUBLIC" }, { id: "me" }, { followers: { some: { followerId: "me", status: "ACCEPTED" } } }] },
    };
    expect(p.follow.findMany.mock.calls[0][0].where).toEqual({ followerId: "me", status: "ACCEPTED" });
    expect(p.vehicle.findMany.mock.calls[0][0].where).toEqual({ AND: [pub, { createdByUserId: author, createdBy: { bannedAt: null } }] });
    for (const model of [p.vehicleEvent, p.vehiclePhoto]) {
      const where = model.findMany.mock.calls[0][0].where;
      expect(where).toMatchObject({ userId: author, hiddenAt: null, vehicle: pub, user: { bannedAt: null } });
      expect(model.count.mock.calls[0][0].where).toEqual(where);
    }
    expect(p.vehicleEvent.findMany.mock.calls[0][0].where.type).toEqual({ not: "CREATED" });
    expect(p.vehicle.findMany.mock.calls[0][0].take).toBe(10); // page * pageSize
  });

  it("merges sources newest first, paginates and sums totals", async () => {
    p.follow.findMany.mockResolvedValue([{ followeeId: "u1" }]);
    p.vehicle.findMany.mockResolvedValue([{ ...veh, createdAt: new Date("2024-01-01"), createdBy: actor }]);
    p.vehicleEvent.findMany.mockResolvedValue([{ id: "e1", title: "Paint", type: "MOD", createdAt: new Date("2024-03-01"), user: actor, vehicle: veh }]);
    p.vehiclePhoto.findMany.mockResolvedValue([{ id: "p1", url: "u", storageKey: "k", caption: null, createdAt: new Date("2024-02-01"), user: actor, vehicle: veh }]);
    p.vehicle.count.mockResolvedValue(1);
    p.vehicleEvent.count.mockResolvedValue(1);
    p.vehiclePhoto.count.mockResolvedValue(1);

    const first = await listFollowFeed("me", 1, 2);
    expect(first.items.map((i) => i.kind)).toEqual(["EVENT", "PHOTO"]);
    expect(first.pagination).toEqual({ page: 1, pageSize: 2, total: 3, totalPages: 2 });
    expect(first.followingCount).toBe(1);

    const second = await listFollowFeed("me", 2, 2);
    expect(second.items.map((i) => i.kind)).toEqual(["VEHICLE"]);
  });
});
