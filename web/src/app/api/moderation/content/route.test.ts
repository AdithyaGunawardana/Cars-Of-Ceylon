import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ getAuthSession: vi.fn() }));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
    user: { findUnique: vi.fn() },
    moderationLog: { create: vi.fn() },
    vehicle: { findUnique: vi.fn(), update: vi.fn() },
    vehiclePhoto: { findUnique: vi.fn(), update: vi.fn() },
    vehicleEvent: { findUnique: vi.fn(), update: vi.fn() },
  },
}));

import { getAuthSession } from "@/auth";
import { prisma } from "@/lib/prisma";
import { POST } from "./route";

function asRole(role: "USER" | "MODERATOR" | "ADMIN") {
  vi.mocked(getAuthSession).mockResolvedValue({ user: { id: "m1" } } as never);
  vi.mocked(prisma.user.findUnique).mockImplementation((async (args: { select: Record<string, boolean> }) =>
    args.select.sessionsValidAfter ? { bannedAt: null, sessionsValidAfter: null } : { id: "m1", role }) as never);
}

function post(body: unknown) {
  return POST(
    new Request("http://localhost/api/moderation/content", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
}

const valid = { targetType: "VEHICLE", targetId: "t1", hidden: true, reason: "spam content" };

describe("POST /api/moderation/content", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.$transaction).mockImplementation((async (fn: (tx: unknown) => unknown) => fn(prisma)) as never);
  });

  it("returns 401 when signed out", async () => {
    vi.mocked(getAuthSession).mockResolvedValue(null as never);
    expect((await post(valid)).status).toBe(401);
  });

  it("returns 403 for a USER", async () => {
    asRole("USER");
    expect((await post(valid)).status).toBe(403);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it.each([
    ["not JSON", "nope"],
    ["unknown targetType", { ...valid, targetType: "USER" }],
    ["short reason", { ...valid, reason: "x" }],
    ["missing hidden", { targetType: "VEHICLE", targetId: "t1", reason: "spam content" }],
  ])("returns 400 for invalid body: %s", async (_name, body) => {
    asRole("MODERATOR");
    expect((await post(body)).status).toBe(400);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("hides a vehicle as MODERATOR and writes a CONTENT_HIDE audit entry", async () => {
    asRole("MODERATOR");
    vi.mocked(prisma.vehicle.findUnique).mockResolvedValue({ hiddenAt: null } as never);
    const res = await post(valid);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ targetType: "VEHICLE", targetId: "t1", hidden: true });
    expect(prisma.vehicle.update).toHaveBeenCalledWith({ where: { id: "t1" }, data: { hiddenAt: expect.any(Date) } });
    expect(prisma.moderationLog.create).toHaveBeenCalledWith({
      data: {
        actorId: "m1",
        action: "CONTENT_HIDE",
        targetType: "VEHICLE",
        targetId: "t1",
        reason: "spam content",
        metadata: undefined,
      },
    });
  });

  it("unhides a vehicle as ADMIN, clears hiddenAt and logs CONTENT_UNHIDE", async () => {
    asRole("ADMIN");
    vi.mocked(prisma.vehicle.findUnique).mockResolvedValue({ hiddenAt: new Date() } as never);
    const res = await post({ ...valid, hidden: false });
    expect(res.status).toBe(200);
    expect(prisma.vehicle.update).toHaveBeenCalledWith({ where: { id: "t1" }, data: { hiddenAt: null } });
    expect(vi.mocked(prisma.moderationLog.create).mock.calls[0][0].data.action).toBe("CONTENT_UNHIDE");
  });

  it("hides a photo via the vehiclePhoto model", async () => {
    asRole("MODERATOR");
    vi.mocked(prisma.vehiclePhoto.findUnique).mockResolvedValue({ hiddenAt: null } as never);
    const res = await post({ ...valid, targetType: "PHOTO" });
    expect(res.status).toBe(200);
    expect(prisma.vehiclePhoto.update).toHaveBeenCalledTimes(1);
    expect(prisma.vehicle.update).not.toHaveBeenCalled();
    expect(vi.mocked(prisma.moderationLog.create).mock.calls[0][0].data.targetType).toBe("PHOTO");
  });

  it("hides a timeline event via the vehicleEvent model", async () => {
    asRole("MODERATOR");
    vi.mocked(prisma.vehicleEvent.findUnique).mockResolvedValue({ hiddenAt: null } as never);
    const res = await post({ ...valid, targetType: "EVENT" });
    expect(res.status).toBe(200);
    expect(prisma.vehicleEvent.update).toHaveBeenCalledTimes(1);
    expect(vi.mocked(prisma.moderationLog.create).mock.calls[0][0].data.targetType).toBe("EVENT");
  });

  it("returns 404 when the target does not exist", async () => {
    asRole("MODERATOR");
    vi.mocked(prisma.vehicle.findUnique).mockResolvedValue(null as never);
    expect((await post(valid)).status).toBe(404);
    expect(prisma.moderationLog.create).not.toHaveBeenCalled();
  });

  it("returns 409 and writes nothing when already hidden", async () => {
    asRole("MODERATOR");
    vi.mocked(prisma.vehicle.findUnique).mockResolvedValue({ hiddenAt: new Date() } as never);
    expect((await post(valid)).status).toBe(409);
    expect(prisma.vehicle.update).not.toHaveBeenCalled();
    expect(prisma.moderationLog.create).not.toHaveBeenCalled();
  });

  it("returns 409 when unhiding content that is not hidden", async () => {
    asRole("MODERATOR");
    vi.mocked(prisma.vehicle.findUnique).mockResolvedValue({ hiddenAt: null } as never);
    expect((await post({ ...valid, hidden: false })).status).toBe(409);
  });
});
