import { beforeEach, describe, expect, it, vi } from "vitest";

const p = vi.hoisted(() => ({
  user: { findUnique: vi.fn(), findMany: vi.fn() },
  vehicle: { findUnique: vi.fn() },
  follow: { findMany: vi.fn() },
}));
const auth = vi.hoisted(() => ({ getAuthSession: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: p }));
vi.mock("@/auth", () => auth);

import { loadAuthzUser, requireSession, resolveModerator, resolveVehicleManager } from "@/lib/api-auth";

async function status(g: { ok: boolean; response?: Response }) {
  expect(g.ok).toBe(false);
  return g.response!.status;
}

beforeEach(() => vi.resetAllMocks());

describe("requireSession", () => {
  it("401 without a session", async () => {
    auth.getAuthSession.mockResolvedValue(null);
    expect(await status(await requireSession())).toBe(401);
  });
  it("401 when the account no longer exists", async () => {
    auth.getAuthSession.mockResolvedValue({ user: { id: "u" } });
    p.user.findUnique.mockResolvedValue(null);
    expect(await status(await requireSession())).toBe(401);
  });
  it("401 when the session was issued before a password reset", async () => {
    auth.getAuthSession.mockResolvedValue({ user: { id: "u" }, issuedAt: 1000 });
    p.user.findUnique.mockResolvedValue({ bannedAt: null, sessionsValidAfter: new Date(2000) });
    expect(await status(await requireSession())).toBe(401);
  });
  it("403 for a banned account", async () => {
    auth.getAuthSession.mockResolvedValue({ user: { id: "u" } });
    p.user.findUnique.mockResolvedValue({ bannedAt: new Date(), sessionsValidAfter: null });
    const g = await requireSession();
    expect(await status(g)).toBe(403);
  });
  it("ok for a valid, newer session", async () => {
    auth.getAuthSession.mockResolvedValue({ user: { id: "u" }, issuedAt: 3000 });
    p.user.findUnique.mockResolvedValue({ bannedAt: null, sessionsValidAfter: new Date(2000) });
    expect(await requireSession()).toEqual({ ok: true, userId: "u" });
  });
});

describe("role guards", () => {
  it("loadAuthzUser 401 for a missing user", async () => {
    p.user.findUnique.mockResolvedValue(null);
    expect(await status(await loadAuthzUser("u"))).toBe(401);
  });
  it("resolveModerator 403 for a plain user, ok for a moderator", async () => {
    p.user.findUnique.mockResolvedValue({ id: "u", role: "USER" });
    expect(await status(await resolveModerator("u"))).toBe(403);
    p.user.findUnique.mockResolvedValue({ id: "u", role: "MODERATOR" });
    expect((await resolveModerator("u")).ok).toBe(true);
  });
});

describe("resolveVehicleManager", () => {
  const veh = { id: "v", createdByUserId: "owner", deletedAt: null, deletedById: null, visibility: "PUBLIC", hiddenAt: null };
  beforeEach(() => {
    p.user.findMany.mockResolvedValue([{ id: "owner", profileVisibility: "PUBLIC" }]);
    p.follow.findMany.mockResolvedValue([]);
  });
  it("404 for a missing vehicle", async () => {
    p.vehicle.findUnique.mockResolvedValue(null);
    p.user.findUnique.mockResolvedValue({ id: "owner", role: "USER" });
    expect(await status(await resolveVehicleManager("v", "owner"))).toBe(404);
  });
  it("404 for a soft-deleted vehicle unless includeDeleted", async () => {
    p.vehicle.findUnique.mockResolvedValue({ ...veh, deletedAt: new Date() });
    p.user.findUnique.mockResolvedValue({ id: "owner", role: "USER" });
    expect(await status(await resolveVehicleManager("v", "owner"))).toBe(404);
    expect((await resolveVehicleManager("v", "owner", { includeDeleted: true })).ok).toBe(true);
  });
  it("403 for a stranger, ok for the owner and a moderator", async () => {
    p.vehicle.findUnique.mockResolvedValue(veh);
    p.user.findUnique.mockResolvedValue({ id: "x", role: "USER" });
    expect(await status(await resolveVehicleManager("v", "x"))).toBe(403);
    p.user.findUnique.mockResolvedValue({ id: "owner", role: "USER" });
    expect((await resolveVehicleManager("v", "owner")).ok).toBe(true);
    p.user.findUnique.mockResolvedValue({ id: "m", role: "MODERATOR" });
    expect((await resolveVehicleManager("v", "m")).ok).toBe(true);
  });
  it("404 (like a missing vehicle) for a stranger who may not see it: PRIVATE, hidden, or a private account", async () => {
    p.user.findUnique.mockResolvedValue({ id: "x", role: "USER" });
    for (const row of [{ ...veh, visibility: "PRIVATE" }, { ...veh, hiddenAt: new Date() }]) {
      p.vehicle.findUnique.mockResolvedValue(row);
      expect(await status(await resolveVehicleManager("v", "x"))).toBe(404);
    }
    p.vehicle.findUnique.mockResolvedValue(veh);
    p.user.findMany.mockResolvedValue([{ id: "owner", profileVisibility: "PRIVATE" }]);
    expect(await status(await resolveVehicleManager("v", "x"))).toBe(404);
    // An ACCEPTED follower may see it, so editing is 403 as before.
    p.follow.findMany.mockResolvedValue([{ followeeId: "owner", status: "ACCEPTED" }]);
    expect(await status(await resolveVehicleManager("v", "x"))).toBe(403);
  });
  it("the guard never returns visibility columns to callers", async () => {
    p.vehicle.findUnique.mockResolvedValue(veh);
    p.user.findUnique.mockResolvedValue({ id: "owner", role: "USER" });
    const guard = await resolveVehicleManager("v", "owner");
    expect(guard.ok && guard.vehicle).toEqual({ id: "v", createdByUserId: "owner", deletedAt: null, deletedById: null });
  });
  it("401 when the acting user is missing", async () => {
    p.vehicle.findUnique.mockResolvedValue(veh);
    p.user.findUnique.mockResolvedValue(null);
    expect(await status(await resolveVehicleManager("v", "ghost"))).toBe(401);
  });
});
