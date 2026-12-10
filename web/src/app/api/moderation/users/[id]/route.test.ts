import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ getAuthSession: vi.fn() }));

vi.mock("@/lib/rate-limit", () => ({ deleteRateLimitsByPrefix: vi.fn().mockResolvedValue(0) }));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $transaction: vi.fn(),
    user: { findUnique: vi.fn(), update: vi.fn() },
    moderationLog: { create: vi.fn() },
  },
}));

import { getAuthSession } from "@/auth";
import { prisma } from "@/lib/prisma";
import { deleteRateLimitsByPrefix } from "@/lib/rate-limit";
import { PATCH } from "./route";

type Role = "USER" | "MODERATOR" | "ADMIN";
type Target = { id: string; role: Role; bannedAt: Date | null; email?: string } | null;

// Actor is "m1"; any other id resolves to the supplied target.
function setup(actorRole: Role, target: Target = { id: "u2", role: "USER", bannedAt: null }) {
  vi.mocked(getAuthSession).mockResolvedValue({ user: { id: "m1" } } as never);
  vi.mocked(prisma.user.findUnique).mockImplementation((async (args: {
    where: { id: string };
    select: Record<string, boolean>;
  }) => {
    if (args.select.sessionsValidAfter) return { bannedAt: null, sessionsValidAfter: null };
    if (args.where.id === "m1") return { id: "m1", role: actorRole };
    return target;
  }) as never);
}

function patch(body: unknown, id = "u2") {
  return PATCH(
    new Request(`http://localhost/api/moderation/users/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) },
  );
}

const ban = { banned: true, reason: "abusive behaviour" };

describe("PATCH /api/moderation/users/:id", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.$transaction).mockImplementation((async (fn: (tx: unknown) => unknown) => fn(prisma)) as never);
  });

  it("returns 401 when signed out", async () => {
    vi.mocked(getAuthSession).mockResolvedValue(null as never);
    expect((await patch(ban)).status).toBe(401);
  });

  it("returns 403 for a USER", async () => {
    setup("USER");
    expect((await patch(ban)).status).toBe(403);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it.each([
    ["not JSON", "nope"],
    ["ban without reason", { banned: true }],
    ["short reason", { banned: true, reason: "x" }],
    ["non-boolean banned", { banned: "yes", reason: "abusive behaviour" }],
  ])("returns 400 for invalid body: %s", async (_name, body) => {
    setup("MODERATOR");
    expect((await patch(body)).status).toBe(400);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("returns 404 when the target user does not exist", async () => {
    setup("MODERATOR", null);
    expect((await patch(ban)).status).toBe(404);
  });

  it("bans a USER as MODERATOR and writes a USER_BAN audit entry", async () => {
    setup("MODERATOR");
    const res = await patch(ban);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ userId: "u2", banned: true });
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: "u2" },
      data: { bannedAt: expect.any(Date), banReason: "abusive behaviour" },
    });
    expect(prisma.moderationLog.create).toHaveBeenCalledWith({
      data: {
        actorId: "m1",
        action: "USER_BAN",
        targetType: "USER",
        targetId: "u2",
        reason: "abusive behaviour",
        metadata: undefined,
      },
    });
  });

  it("unbans without a reason as ADMIN, clears ban fields and logs USER_UNBAN", async () => {
    setup("ADMIN", { id: "u2", role: "USER", bannedAt: new Date() });
    const res = await patch({ banned: false });
    expect(res.status).toBe(200);
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: "u2" }, data: { bannedAt: null, banReason: null } });
    const data = vi.mocked(prisma.moderationLog.create).mock.calls[0][0].data;
    expect(data.action).toBe("USER_UNBAN");
    expect(data.reason).toBeNull();
  });

  it("lets an ADMIN ban a MODERATOR", async () => {
    setup("ADMIN", { id: "u2", role: "MODERATOR", bannedAt: null });
    expect((await patch(ban)).status).toBe(200);
  });

  it("forbids a MODERATOR from banning another MODERATOR", async () => {
    setup("MODERATOR", { id: "u2", role: "MODERATOR", bannedAt: null });
    expect((await patch(ban)).status).toBe(403);
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.moderationLog.create).not.toHaveBeenCalled();
  });

  it.each<Role>(["MODERATOR", "ADMIN"])("forbids %s from banning an ADMIN", async (actor) => {
    setup(actor, { id: "u2", role: "ADMIN", bannedAt: null });
    expect((await patch(ban)).status).toBe(403);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("forbids banning yourself", async () => {
    setup("ADMIN", { id: "m1", role: "ADMIN", bannedAt: null });
    expect((await patch(ban, "m1")).status).toBe(403);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("returns 409 when the user is already banned", async () => {
    setup("MODERATOR", { id: "u2", role: "USER", bannedAt: new Date() });
    expect((await patch(ban)).status).toBe(409);
    expect(prisma.moderationLog.create).not.toHaveBeenCalled();
  });

  it("returns 409 when unbanning a user who is not banned", async () => {
    setup("MODERATOR");
    expect((await patch({ banned: false })).status).toBe(409);
  });

  it("clears the target's sign-in counters (normalised email) after an unban", async () => {
    setup("ADMIN", { id: "u2", role: "USER", bannedAt: new Date(), email: "Nimal@Example.com" });
    expect((await patch({ banned: false })).status).toBe(200);
    expect(deleteRateLimitsByPrefix).toHaveBeenCalledWith("login:nimal@example.com:");
  });

  it("does not touch sign-in counters on a ban or a rejected unban", async () => {
    setup("MODERATOR", { id: "u2", role: "USER", bannedAt: null, email: "nimal@example.com" });
    expect((await patch(ban)).status).toBe(200);
    expect((await patch({ banned: false })).status).toBe(409);
    expect(deleteRateLimitsByPrefix).not.toHaveBeenCalled();
  });
});
