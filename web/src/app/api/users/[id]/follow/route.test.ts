import { beforeEach, describe, expect, it, vi } from "vitest";
import { Prisma } from "@prisma/client";
import { apiErrorSchema } from "@/lib/contracts/api-contracts";
import { followMutationResponseSchema } from "@/lib/contracts/user-contracts";

vi.mock("@/auth", () => ({
  getAuthSession: vi.fn(),
}));

vi.mock("@/lib/prisma", () => {
  const prisma = {
    user: {
      findUnique: vi.fn(),
    },
    follow: {
      upsert: vi.fn(),
      findUnique: vi.fn(),
      deleteMany: vi.fn(),
    },
    // POST reads the followee row with `SELECT ... FOR SHARE` inside a transaction; the mock answers it from
    // user.findUnique so each test arranges the target in one place.
    $queryRaw: vi.fn(async (_sql: TemplateStringsArray, id: string) => {
      const row = await prisma.user.findUnique({ where: { id } } as never);
      return row ? [row] : [];
    }),
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(prisma)),
  };
  return { prisma };
});

import { getAuthSession } from "@/auth";
import { prisma } from "@/lib/prisma";
import { DELETE, POST } from "./route";

describe("/api/users/:id/follow route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when the caller is not signed in", async () => {
    vi.mocked(getAuthSession).mockResolvedValue(null as never);

    const response = await POST(new Request("http://localhost/api/users/u2/follow", { method: "POST" }), {
      params: Promise.resolve({ id: "u2" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(401);
    expect(apiErrorSchema.safeParse(payload).success).toBe(true);
    expect(payload.error).toBe("Unauthorized");
  });

  it("returns 400 when attempting to follow yourself", async () => {
    vi.mocked(getAuthSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: "u1", role: "USER", bannedAt: null } as never);

    const response = await POST(new Request("http://localhost/api/users/u1/follow", { method: "POST" }), {
      params: Promise.resolve({ id: "u1" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(400);
    expect(apiErrorSchema.safeParse(payload).success).toBe(true);
    expect(payload.error).toBe("You cannot follow yourself.");
  });

  const post = (id = "u2") =>
    POST(new Request(`http://localhost/api/users/${id}/follow`, { method: "POST" }), { params: Promise.resolve({ id }) });

  it("creates an ACCEPTED follow of a PUBLIC account", async () => {
    vi.mocked(getAuthSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: "u2", profileVisibility: "PUBLIC" } as never);
    vi.mocked(prisma.follow.upsert).mockResolvedValue({ status: "ACCEPTED" } as never);

    const response = await post();
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(followMutationResponseSchema.safeParse(payload).success).toBe(true);
    expect(payload).toEqual({ following: true, status: "ACCEPTED" });
    expect(prisma.follow.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: { followerId: "u1", followeeId: "u2", status: "ACCEPTED" },
        update: {},
      }),
    );
    // The followee's visibility is read under a row lock, so a concurrent PRIVATE -> PUBLIC switch cannot be missed.
    expect((vi.mocked(prisma.$queryRaw).mock.calls[0][0] as TemplateStringsArray).join("?")).toMatch(/FOR SHARE/);
    expect(vi.mocked(prisma.$queryRaw).mock.calls[0][1]).toBe("u2");
  });

  it("creates a PENDING request for a PRIVATE account (status set explicitly)", async () => {
    vi.mocked(getAuthSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: "u2", profileVisibility: "PRIVATE" } as never);
    vi.mocked(prisma.follow.upsert).mockResolvedValue({ status: "PENDING" } as never);

    const response = await post();
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload).toEqual({ following: false, status: "PENDING" });
    expect(prisma.follow.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: { followerId: "u1", followeeId: "u2", status: "PENDING" } }),
    );
  });

  it("is idempotent: an existing follow is returned unchanged (an empty update never downgrades ACCEPTED)", async () => {
    vi.mocked(getAuthSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: "u2", profileVisibility: "PRIVATE" } as never);
    vi.mocked(prisma.follow.upsert).mockResolvedValue({ status: "ACCEPTED" } as never);

    const payload = await (await post()).json();

    expect(payload).toEqual({ following: true, status: "ACCEPTED" });
    expect(vi.mocked(prisma.follow.upsert).mock.calls[0][0].update).toEqual({});
  });

  it("returns 404 for an unknown target and writes nothing", async () => {
    vi.mocked(getAuthSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(prisma.user.findUnique).mockImplementation((async (args: { where: { id: string } }) =>
      args.where.id === "u1" ? { id: "u1", role: "USER", bannedAt: null } : null) as never);

    const response = await post();

    expect(response.status).toBe(404);
    expect(prisma.follow.upsert).not.toHaveBeenCalled();
  });

  it("deletes a follow edge for a valid target", async () => {
    vi.mocked(getAuthSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: "u2" } as never);

    const response = await DELETE(new Request("http://localhost/api/users/u2/follow", { method: "DELETE" }), {
      params: Promise.resolve({ id: "u2" }),
    });
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(followMutationResponseSchema.safeParse(payload).success).toBe(true);
    expect(payload).toEqual({ following: false, status: null });
    expect(prisma.follow.deleteMany).toHaveBeenCalledWith({
      where: {
        followerId: "u1",
        followeeId: "u2",
      },
    });
  });
  it("treats a lost first-follow race (P2002) as already following and returns the winner's row", async () => {
    vi.mocked(getAuthSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: "u2", profileVisibility: "PRIVATE" } as never);
    vi.mocked(prisma.follow.upsert).mockRejectedValue(new Prisma.PrismaClientKnownRequestError("mock", { code: "P2002", clientVersion: "test" }));
    vi.mocked(prisma.follow.findUnique).mockResolvedValue({ status: "PENDING" } as never);

    const response = await post();
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload).toEqual({ following: false, status: "PENDING" });
    expect(prisma.follow.findUnique).toHaveBeenCalledWith({
      where: { followerId_followeeId: { followerId: "u1", followeeId: "u2" } },
      select: { status: true },
    });
  });

  it("rethrows a P2002 when the winning row cannot be read back", async () => {
    vi.mocked(getAuthSession).mockResolvedValue({ user: { id: "u1" } } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: "u2", profileVisibility: "PUBLIC" } as never);
    vi.mocked(prisma.follow.upsert).mockRejectedValue(new Prisma.PrismaClientKnownRequestError("mock", { code: "P2002", clientVersion: "test" }));
    vi.mocked(prisma.follow.findUnique).mockResolvedValue(null as never);

    await expect(post()).rejects.toThrow();
  });

});
