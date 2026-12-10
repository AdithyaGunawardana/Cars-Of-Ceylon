import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api-auth", () => ({
  requireSession: vi.fn(),
  errorResponse: (message: string, status: number, extra?: { headers?: HeadersInit }) =>
    Response.json({ error: message }, { status, headers: extra?.headers }),
}));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { follow: { updateMany: vi.fn(), deleteMany: vi.fn() } } }));

import { requireSession } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { PATCH } from "./route";

const patch = (body: unknown, followerId = "f1") =>
  PATCH(new Request("http://localhost/x", { method: "PATCH", body: JSON.stringify(body) }), { params: Promise.resolve({ followerId }) });

describe("PATCH /api/account/follow-requests/:followerId", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(requireSession).mockResolvedValue({ ok: true, userId: "me" } as never);
    vi.mocked(rateLimit).mockResolvedValue({ allowed: true, remaining: 1, retryAfterSeconds: 0 });
  });

  it("401 without a session", async () => {
    vi.mocked(requireSession).mockResolvedValue({ ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) } as never);
    expect((await patch({ action: "accept" })).status).toBe(401);
  });

  it("429 when rate limited", async () => {
    vi.mocked(rateLimit).mockResolvedValue({ allowed: false, remaining: 0, retryAfterSeconds: 9 });
    const res = await patch({ action: "accept" });
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("9");
  });

  it("400 on an invalid action", async () => {
    expect((await patch({ action: "ban" })).status).toBe(400);
    expect((await patch({})).status).toBe(400);
  });

  it("accept sets ACCEPTED only on a PENDING request addressed to the session user", async () => {
    vi.mocked(prisma.follow.updateMany).mockResolvedValue({ count: 1 } as never);
    const res = await patch({ action: "accept" });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(prisma.follow.updateMany).toHaveBeenCalledWith({
      where: { followerId: "f1", followeeId: "me", status: "PENDING" },
      data: { status: "ACCEPTED" },
    });
  });

  it("decline deletes the PENDING row", async () => {
    vi.mocked(prisma.follow.deleteMany).mockResolvedValue({ count: 1 } as never);
    expect((await patch({ action: "decline" })).status).toBe(200);
    expect(prisma.follow.deleteMany).toHaveBeenCalledWith({ where: { followerId: "f1", followeeId: "me", status: "PENDING" } });
  });

  it("404 when there is no pending request (both actions)", async () => {
    vi.mocked(prisma.follow.updateMany).mockResolvedValue({ count: 0 } as never);
    vi.mocked(prisma.follow.deleteMany).mockResolvedValue({ count: 0 } as never);
    expect((await patch({ action: "accept" })).status).toBe(404);
    expect((await patch({ action: "decline" })).status).toBe(404);
  });
});
