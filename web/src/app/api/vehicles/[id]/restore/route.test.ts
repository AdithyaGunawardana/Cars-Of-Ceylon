import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ getAuthSession: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: { user: { findUnique: vi.fn() }, vehicle: { findUnique: vi.fn(), update: vi.fn() }, $transaction: vi.fn() },
}));
vi.mock("@/lib/moderation-log", () => ({ writeModerationLog: vi.fn() }));

import { getAuthSession } from "@/auth";
import { writeModerationLog } from "@/lib/moderation-log";
import { prisma } from "@/lib/prisma";
import { POST } from "./route";

const ctx = (id = "v1") => ({ params: Promise.resolve({ id }) });
const call = (id?: string) => POST(new Request("http://localhost/api/vehicles/v1/restore", { method: "POST" }), ctx(id));
const deleted = { id: "v1", createdByUserId: "owner", deletedAt: new Date("2026-11-20T00:00:00Z"), deletedById: "owner" };

// requireSession and resolveVehicleManager both read user: first the ban check, then id and role.
function setup(userId: string, role: string, vehicle: unknown) {
  vi.mocked(getAuthSession).mockResolvedValue({ user: { id: userId } } as never);
  vi.mocked(prisma.user.findUnique).mockImplementation((async (args: { select: Record<string, boolean> }) =>
    args.select.role ? { id: userId, role } : { bannedAt: null, sessionsValidAfter: null }) as never);
  vi.mocked(prisma.vehicle.findUnique).mockResolvedValue(vehicle as never);
  const tx = { vehicle: { update: vi.fn() } };
  vi.mocked(prisma.$transaction).mockImplementation((async (fn: (t: typeof tx) => unknown) => fn(tx)) as never);
  return tx;
}

describe("POST /api/vehicles/:id/restore", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("returns 401 when not signed in", async () => {
    vi.mocked(getAuthSession).mockResolvedValue(null as never);
    expect((await call()).status).toBe(401);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("returns 404 when the vehicle does not exist", async () => {
    setup("owner", "USER", null);
    const response = await call();
    expect(response.status).toBe(404);
    expect((await response.json()).error).toBe("Vehicle not found");
  });

  it("returns 403 when a different regular user tries to restore", async () => {
    setup("other", "USER", deleted);
    const response = await call();
    expect(response.status).toBe(403);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("returns 409 when the vehicle is not deleted", async () => {
    setup("owner", "USER", { ...deleted, deletedAt: null, deletedById: null });
    const response = await call();
    expect(response.status).toBe(409);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("returns 403 when the owner tries to undo a moderator's deletion", async () => {
    setup("owner", "USER", { ...deleted, deletedById: "mod1" });
    const response = await call();
    expect(response.status).toBe(403);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("restores the owner's own deletion without writing a moderation log", async () => {
    const tx = setup("owner", "USER", deleted);
    const response = await call();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ restored: true });
    expect(tx.vehicle.update).toHaveBeenCalledWith({ where: { id: "v1" }, data: { deletedAt: null, deletedById: null } });
    expect(writeModerationLog).not.toHaveBeenCalled();
  });

  it("lets a moderator restore a moderator-deleted vehicle and logs VEHICLE_RESTORE", async () => {
    const tx = setup("mod2", "MODERATOR", { ...deleted, deletedById: "mod1" });
    const response = await call();
    expect(response.status).toBe(200);
    expect(tx.vehicle.update).toHaveBeenCalledOnce();
    expect(writeModerationLog).toHaveBeenCalledWith(tx, {
      actorId: "mod2",
      action: "VEHICLE_RESTORE",
      targetType: "VEHICLE",
      targetId: "v1",
    });
  });
});
