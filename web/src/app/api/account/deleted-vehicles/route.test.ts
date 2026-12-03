import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ getAuthSession: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: { user: { findUnique: vi.fn() }, vehicle: { findMany: vi.fn() } },
}));

import { getAuthSession } from "@/auth";
import { prisma } from "@/lib/prisma";
import { GET } from "./route";

const DAY = 24 * 60 * 60 * 1000;

describe("GET /api/account/deleted-vehicles", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("returns 401 when not signed in", async () => {
    vi.mocked(getAuthSession).mockResolvedValue(null as never);
    const response = await GET();
    expect(response.status).toBe(401);
    expect(prisma.vehicle.findMany).not.toHaveBeenCalled();
  });

  it("returns 403 for a suspended account", async () => {
    vi.mocked(getAuthSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ bannedAt: new Date(), sessionsValidAfter: null } as never);
    const response = await GET();
    expect(response.status).toBe(403);
    expect(prisma.vehicle.findMany).not.toHaveBeenCalled();
  });

  it("queries only the caller's own soft-deleted vehicles, newest deletion first", async () => {
    vi.mocked(getAuthSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ bannedAt: null, sessionsValidAfter: null } as never);
    vi.mocked(prisma.vehicle.findMany).mockResolvedValue([]);

    const response = await GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ items: [] });
    const args = vi.mocked(prisma.vehicle.findMany).mock.calls[0][0]!;
    expect(args.where).toEqual({ createdByUserId: "u1", deletedAt: { not: null } });
    expect(args.orderBy).toEqual({ deletedAt: "desc" });
  });

  it("maps items with purgeOn 30 days out and restorable only when the owner deleted it", async () => {
    vi.mocked(getAuthSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ bannedAt: null, sessionsValidAfter: null } as never);
    const deletedAt = new Date("2026-11-01T10:00:00.000Z");
    vi.mocked(prisma.vehicle.findMany).mockResolvedValue([
      { id: "v1", manufacturer: "Toyota", model: "Aqua", year: 2015, uniqueIdentifier: "CAB-1", deletedAt, deletedById: "u1" },
      { id: "v2", manufacturer: "Honda", model: "Fit", year: 2012, uniqueIdentifier: null, deletedAt, deletedById: "mod1" },
    ] as never);

    const payload = await (await GET()).json();

    expect(payload.items).toHaveLength(2);
    expect(payload.items[0]).toMatchObject({
      id: "v1",
      deletedAt: deletedAt.toISOString(),
      restorable: true,
      purgeOn: new Date(deletedAt.getTime() + 30 * DAY).toISOString(),
    });
    expect(payload.items[1]).toMatchObject({ id: "v2", restorable: false });
    expect(payload.items[0]).not.toHaveProperty("deletedById");
  });
});
