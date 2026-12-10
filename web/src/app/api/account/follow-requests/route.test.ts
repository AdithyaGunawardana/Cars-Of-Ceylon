import { beforeEach, describe, expect, it, vi } from "vitest";
import { followRequestListWireSchema } from "@/lib/contracts/response-schemas";

vi.mock("@/lib/api-auth", () => ({
  requireSession: vi.fn(),
  errorResponse: (message: string, status: number) => Response.json({ error: message }, { status }),
}));
vi.mock("@/lib/read-url", () => ({ resolveNullableReadUrl: async (_k: unknown, url: string | null) => url }));
vi.mock("@/lib/prisma", () => ({ prisma: { follow: { findMany: vi.fn(), count: vi.fn() } } }));

import { requireSession } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";
import { GET } from "./route";

const get = (qs = "") => GET(new Request(`http://localhost/api/account/follow-requests${qs}`));

describe("GET /api/account/follow-requests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireSession).mockResolvedValue({ ok: true, userId: "me" } as never);
  });

  it("returns the session's auth failure (401)", async () => {
    vi.mocked(requireSession).mockResolvedValue({ ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) } as never);
    expect((await get()).status).toBe(401);
    expect(prisma.follow.findMany).not.toHaveBeenCalled();
  });

  it("400s on bad paging", async () => {
    expect((await get("?pageSize=500")).status).toBe(400);
    expect((await get("?page=0")).status).toBe(400);
  });

  it("lists pending requests newest first, only to me, excluding banned requesters, with pendingCount", async () => {
    vi.mocked(prisma.follow.findMany).mockResolvedValue([
      { followerId: "a", createdAt: new Date("2026-01-02T00:00:00Z"), follower: { name: "A", image: "https://x.test/a.png", avatarKey: null } },
      { followerId: "b", createdAt: new Date("2026-01-01T00:00:00Z"), follower: { name: null, image: null, avatarKey: null } },
    ] as never);
    vi.mocked(prisma.follow.count).mockResolvedValue(42 as never);

    const res = await get("?page=2&pageSize=2");
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(followRequestListWireSchema.safeParse(body).success).toBe(true);
    expect(body.items[0]).toEqual({ followerId: "a", name: "A", image: "https://x.test/a.png", createdAt: "2026-01-02T00:00:00.000Z" });
    expect(body.pagination).toEqual({ page: 2, pageSize: 2, total: 42, totalPages: 21 });
    expect(body.pendingCount).toBe(42);
    const args = vi.mocked(prisma.follow.findMany).mock.calls[0][0]!;
    expect(args.where).toEqual({ followeeId: "me", status: "PENDING", follower: { bannedAt: null } });
    expect(args.orderBy).toEqual([{ createdAt: "desc" }, { followerId: "desc" }]);
    expect(args.skip).toBe(2);
    expect(args.take).toBe(2);
  });
});
