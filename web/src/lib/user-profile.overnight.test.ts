import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/read-url", () => ({
  resolveNullableReadUrl: vi.fn(async (_key: string | null, fallback: string | null) => fallback),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    vehicle: { findMany: vi.fn() },
    follow: { count: vi.fn(), findFirst: vi.fn() },
  },
}));

import { prisma } from "@/lib/prisma";
import { loadUserProfile } from "./user-profile";

type Viewer = { id: string; role: "USER" | "MODERATOR" | "ADMIN" } | null;

function setup(viewer: Viewer) {
  vi.mocked(prisma.user.findUnique).mockImplementation((async (args: { where: { id: string } }) =>
    args.where.id === "owner"
      ? { id: "owner", name: "Owner", email: "o@example.com", image: null, avatarKey: null, profile: null, bannedAt: null, role: "USER" }
      : viewer) as never);
  vi.mocked(prisma.vehicle.findMany).mockResolvedValue([] as never);
  vi.mocked(prisma.follow.count).mockResolvedValue(0 as never);
  vi.mocked(prisma.follow.findFirst).mockResolvedValue(null as never);
}

function vehicleWhere() {
  return vi.mocked(prisma.vehicle.findMany).mock.calls[0]![0]!.where;
}

describe("loadUserProfile vehicle visibility", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("includes the owner's PRIVATE vehicles when the owner views their own profile", async () => {
    setup({ id: "owner", role: "USER" });
    await loadUserProfile("owner", "owner");
    expect(vehicleWhere()).toEqual({ createdByUserId: "owner", deletedAt: null });
    expect(vehicleWhere()).not.toHaveProperty("visibility");
  });

  it.each([
    ["another user", { id: "u2", role: "USER" as const }],
    ["a signed-out caller", null],
  ])("restricts to listed (PUBLIC, non-hidden, account rule) vehicles for %s", async (_label, viewer) => {
    setup(viewer);
    await loadUserProfile("owner", viewer?.id);
    const accountRule = viewer
      ? { OR: [{ profileVisibility: "PUBLIC" }, { id: "u2" }, { followers: { some: { followerId: "u2", status: "ACCEPTED" } } }] }
      : { profileVisibility: "PUBLIC" };
    expect(vehicleWhere()).toEqual({
      AND: [{ visibility: "PUBLIC", deletedAt: null, hiddenAt: null, createdBy: accountRule }, { createdByUserId: "owner" }],
    });
  });

  it("counts ACCEPTED follows only", async () => {
    setup(null);
    await loadUserProfile("owner");
    expect(vi.mocked(prisma.follow.count).mock.calls.map((call) => call[0]!.where)).toEqual([
      { followeeId: "owner", status: "ACCEPTED" },
      { followerId: "owner", status: "ACCEPTED" },
    ]);
  });

  it.each(["MODERATOR", "ADMIN"] as const)("lets a %s see private vehicles", async (role) => {
    setup({ id: "m1", role });
    await loadUserProfile("owner", "m1");
    expect(vehicleWhere()).not.toHaveProperty("visibility");
  });
});
