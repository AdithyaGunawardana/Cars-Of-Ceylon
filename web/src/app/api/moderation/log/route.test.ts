import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ getAuthSession: vi.fn() }));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    moderationLog: { findMany: vi.fn(), count: vi.fn() },
  },
}));

import { getAuthSession } from "@/auth";
import { prisma } from "@/lib/prisma";
import { GET } from "./route";

function asRole(role: "USER" | "MODERATOR" | "ADMIN") {
  vi.mocked(getAuthSession).mockResolvedValue({ user: { id: "m1" } } as never);
  vi.mocked(prisma.user.findUnique).mockImplementation((async (args: { select: Record<string, boolean> }) =>
    args.select.sessionsValidAfter ? { bannedAt: null, sessionsValidAfter: null } : { id: "m1", role }) as never);
}

const get = (qs = "") => GET(new Request(`http://localhost/api/moderation/log${qs}`));

describe("GET /api/moderation/log", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.moderationLog.findMany).mockResolvedValue([{ id: "l1" }] as never);
    vi.mocked(prisma.moderationLog.count).mockResolvedValue(60 as never);
  });

  it("returns 401 when signed out", async () => {
    vi.mocked(getAuthSession).mockResolvedValue(null as never);
    expect((await get()).status).toBe(401);
  });

  it("returns 403 for a USER", async () => {
    asRole("USER");
    expect((await get()).status).toBe(403);
    expect(prisma.moderationLog.findMany).not.toHaveBeenCalled();
  });

  it("returns the first page with defaults for a MODERATOR", async () => {
    asRole("MODERATOR");
    const res = await get();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      items: [{ id: "l1" }],
      pagination: { page: 1, pageSize: 25, total: 60, totalPages: 3 },
    });
    expect(prisma.moderationLog.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 0, take: 25, where: {} }));
  });

  it("paginates and filters for an ADMIN", async () => {
    asRole("ADMIN");
    const res = await get("?page=2&pageSize=10&action=USER_BAN&targetType=USER&targetId=u9");
    expect(res.status).toBe(200);
    expect((await res.json()).pagination).toEqual({ page: 2, pageSize: 10, total: 60, totalPages: 6 });
    expect(prisma.moderationLog.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 10, take: 10, where: { action: "USER_BAN", targetType: "USER", targetId: "u9" } }),
    );
  });

  it.each(["?page=0", "?pageSize=101", "?action=NOPE", "?targetType=CAR", "?page=abc"])(
    "returns 400 for invalid query %s",
    async (qs) => {
      asRole("MODERATOR");
      expect((await get(qs)).status).toBe(400);
      expect(prisma.moderationLog.findMany).not.toHaveBeenCalled();
    },
  );
});
