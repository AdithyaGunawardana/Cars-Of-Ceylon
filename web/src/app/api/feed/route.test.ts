import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ getAuthSession: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: vi.fn() } } }));
vi.mock("@/lib/feed-queries", () => ({ listFollowFeed: vi.fn() }));

import { getAuthSession } from "@/auth";
import { listFollowFeed } from "@/lib/feed-queries";
import { prisma } from "@/lib/prisma";
import { GET } from "./route";

const get = (qs = "") => GET(new Request(`http://localhost/api/feed${qs}`));

describe("GET /api/feed", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("returns 401 when not signed in", async () => {
    vi.mocked(getAuthSession).mockResolvedValue(null as never);
    expect((await get()).status).toBe(401);
    expect(listFollowFeed).not.toHaveBeenCalled();
  });

  it("returns 403 for a suspended account", async () => {
    vi.mocked(getAuthSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ bannedAt: new Date(), sessionsValidAfter: null } as never);
    expect((await get()).status).toBe(403);
    expect(listFollowFeed).not.toHaveBeenCalled();
  });

  it.each(["?page=0", "?page=101", "?pageSize=0", "?pageSize=51", "?page=abc"])("returns 400 for %s", async (qs) => {
    vi.mocked(getAuthSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ bannedAt: null, sessionsValidAfter: null } as never);
    expect((await get(qs)).status).toBe(400);
    expect(listFollowFeed).not.toHaveBeenCalled();
  });

  it("uses defaults page 1 / size 20 and the session user id", async () => {
    vi.mocked(getAuthSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ bannedAt: null, sessionsValidAfter: null } as never);
    const feed = { items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 }, followingCount: 0 };
    vi.mocked(listFollowFeed).mockResolvedValue(feed as never);

    const response = await get();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(feed);
    expect(listFollowFeed).toHaveBeenCalledWith("u1", 1, 20);
  });

  it("passes parsed page and pageSize through", async () => {
    vi.mocked(getAuthSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ bannedAt: null, sessionsValidAfter: null } as never);
    vi.mocked(listFollowFeed).mockResolvedValue({ items: [] } as never);
    await get("?page=3&pageSize=50");
    expect(listFollowFeed).toHaveBeenCalledWith("u1", 3, 50);
  });
});
