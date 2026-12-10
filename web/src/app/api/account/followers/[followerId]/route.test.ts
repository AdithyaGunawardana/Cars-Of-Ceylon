import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api-auth", () => ({
  requireSession: vi.fn(),
  errorResponse: (message: string, status: number, extra?: { headers?: HeadersInit }) =>
    Response.json({ error: message }, { status, headers: extra?.headers }),
}));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { follow: { deleteMany: vi.fn() } } }));

import { requireSession } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { DELETE } from "./route";

const del = (followerId = "f1") =>
  DELETE(new Request("http://localhost/x", { method: "DELETE" }), { params: Promise.resolve({ followerId }) });

describe("DELETE /api/account/followers/:followerId", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireSession).mockResolvedValue({ ok: true, userId: "me" } as never);
    vi.mocked(rateLimit).mockResolvedValue({ allowed: true, remaining: 1, retryAfterSeconds: 0 });
  });

  it("401 without a session", async () => {
    vi.mocked(requireSession).mockResolvedValue({ ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) } as never);
    expect((await del()).status).toBe(401);
    expect(prisma.follow.deleteMany).not.toHaveBeenCalled();
  });

  it("429 when rate limited", async () => {
    vi.mocked(rateLimit).mockResolvedValue({ allowed: false, remaining: 0, retryAfterSeconds: 3 });
    expect((await del()).status).toBe(429);
  });

  it("removes only an ACCEPTED follower of the session user", async () => {
    vi.mocked(prisma.follow.deleteMany).mockResolvedValue({ count: 1 } as never);
    const res = await del();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(prisma.follow.deleteMany).toHaveBeenCalledWith({ where: { followerId: "f1", followeeId: "me", status: "ACCEPTED" } });
  });

  it("404 when that user is not a follower", async () => {
    vi.mocked(prisma.follow.deleteMany).mockResolvedValue({ count: 0 } as never);
    expect((await del()).status).toBe(404);
  });
});
