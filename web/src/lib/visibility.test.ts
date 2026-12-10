import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  user: { findUnique: vi.fn(), findMany: vi.fn() },
  follow: { findUnique: vi.fn(), findMany: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: db }));

import {
  canViewAccountContent,
  canViewVehicleWith,
  contentCountSelect,
  getFollowStatus,
  isAcceptedFollower,
  listedContentWhere,
  listedVehicleSql,
  listedVehicleWhere,
  loadAccountAccess,
  ownerVisibleToViewerWhere,
  resolveViewer,
  viewerCanSeeVehicle,
  type FollowStatusValue,
  type ProfileVisibilityValue,
  type Viewer,
} from "@/lib/visibility";

const OWNER = "owner";

// Every viewer kind from the spec, with the follow status it has towards OWNER.
const viewers = {
  anonymous: { viewer: null, follow: "NONE" },
  stranger: { viewer: { id: "stranger", role: "USER" }, follow: "NONE" },
  pending: { viewer: { id: "pending", role: "USER" }, follow: "PENDING" },
  follower: { viewer: { id: "follower", role: "USER" }, follow: "ACCEPTED" },
  owner: { viewer: { id: OWNER, role: "USER" }, follow: "NONE" },
  moderator: { viewer: { id: "mod", role: "MODERATOR" }, follow: "NONE" },
  admin: { viewer: { id: "admin", role: "ADMIN" }, follow: "NONE" },
} satisfies Record<string, { viewer: Viewer; follow: FollowStatusValue }>;
type ViewerKind = keyof typeof viewers;
const ALL = Object.keys(viewers) as ViewerKind[];

type State = "live" | "hidden" | "deleted";

// The spec's effective-visibility table, written out explicitly: who may see vehicle X.
const table: [ProfileVisibilityValue, "PUBLIC" | "PRIVATE", State, ViewerKind[]][] = [
  ["PUBLIC", "PUBLIC", "live", ALL],
  ["PUBLIC", "PUBLIC", "hidden", ["owner", "moderator", "admin"]],
  ["PUBLIC", "PUBLIC", "deleted", ["moderator", "admin"]],
  ["PUBLIC", "PRIVATE", "live", ["owner", "moderator", "admin"]],
  ["PUBLIC", "PRIVATE", "hidden", ["owner", "moderator", "admin"]],
  ["PUBLIC", "PRIVATE", "deleted", ["moderator", "admin"]],
  ["PRIVATE", "PUBLIC", "live", ["follower", "owner", "moderator", "admin"]],
  ["PRIVATE", "PUBLIC", "hidden", ["owner", "moderator", "admin"]],
  ["PRIVATE", "PUBLIC", "deleted", ["moderator", "admin"]],
  ["PRIVATE", "PRIVATE", "live", ["owner", "moderator", "admin"]],
  ["PRIVATE", "PRIVATE", "hidden", ["owner", "moderator", "admin"]],
  ["PRIVATE", "PRIVATE", "deleted", ["moderator", "admin"]],
];

function vehicleFor(visibility: "PUBLIC" | "PRIVATE", state: State) {
  return {
    visibility,
    createdByUserId: OWNER,
    deletedAt: state === "deleted" ? new Date() : null,
    hiddenAt: state === "hidden" ? new Date() : null,
  };
}

const cases = table.flatMap(([account, visibility, state, allowed]) =>
  ALL.map((kind) => [account, visibility, state, kind, allowed.includes(kind)] as const),
);

describe("canViewVehicleWith (pure effective rule)", () => {
  it.each(cases)("account %s, vehicle %s, %s, viewer %s -> %s", (account, visibility, state, kind, expected) => {
    const { viewer, follow } = viewers[kind];
    const access = { ownerProfileVisibility: account, viewerFollowStatus: follow };
    expect(canViewVehicleWith(viewer, vehicleFor(visibility, state), access)).toBe(expected);
  });

  it("treats undefined like a signed-out viewer", () => {
    const access = { ownerProfileVisibility: "PRIVATE" as const, viewerFollowStatus: "NONE" as const };
    expect(canViewVehicleWith(undefined, vehicleFor("PUBLIC", "live"), access)).toBe(false);
  });
});

describe("canViewAccountContent", () => {
  it("opens PUBLIC accounts to everyone and PRIVATE ones to owner, moderators and ACCEPTED followers", () => {
    for (const kind of ALL) {
      const { viewer, follow } = viewers[kind];
      expect(canViewAccountContent(viewer, OWNER, { ownerProfileVisibility: "PUBLIC", viewerFollowStatus: follow })).toBe(true);
      expect(canViewAccountContent(viewer, OWNER, { ownerProfileVisibility: "PRIVATE", viewerFollowStatus: follow })).toBe(
        ["follower", "owner", "moderator", "admin"].includes(kind),
      );
    }
  });
});

describe("viewerCanSeeVehicle (loads account facts)", () => {
  beforeEach(() => vi.resetAllMocks());

  function arrange(account: ProfileVisibilityValue, follow: FollowStatusValue, viewerId: string | null) {
    db.user.findMany.mockResolvedValue([{ id: OWNER, profileVisibility: account }]);
    db.follow.findMany.mockResolvedValue(follow === "NONE" || !viewerId ? [] : [{ followeeId: OWNER, status: follow }]);
  }

  it.each(cases)("account %s, vehicle %s, %s, viewer %s -> %s", async (account, visibility, state, kind, expected) => {
    const { viewer, follow } = viewers[kind];
    arrange(account, follow, viewer?.id ?? null);
    expect(await viewerCanSeeVehicle(viewer, vehicleFor(visibility, state))).toBe(expected);
  });

  it("skips the lookups when the vehicle-level rule already decides, or for owners and moderators", async () => {
    await viewerCanSeeVehicle(null, vehicleFor("PRIVATE", "live"));
    await viewerCanSeeVehicle(viewers.owner.viewer, vehicleFor("PUBLIC", "live"));
    await viewerCanSeeVehicle(viewers.moderator.viewer, vehicleFor("PUBLIC", "live"));
    expect(db.user.findMany).not.toHaveBeenCalled();
    expect(db.follow.findMany).not.toHaveBeenCalled();
  });

  it("treats a vehicle whose owner row is missing as not visible", async () => {
    db.user.findMany.mockResolvedValue([]);
    db.follow.findMany.mockResolvedValue([]);
    expect(await viewerCanSeeVehicle(viewers.stranger.viewer, vehicleFor("PUBLIC", "live"))).toBe(false);
  });
});

describe("lookups", () => {
  beforeEach(() => vi.resetAllMocks());

  it("getFollowStatus / isAcceptedFollower read the follow row", async () => {
    expect(await getFollowStatus(null, OWNER)).toBe("NONE");
    expect(await getFollowStatus(OWNER, OWNER)).toBe("NONE");
    expect(db.follow.findUnique).not.toHaveBeenCalled();
    db.follow.findUnique.mockResolvedValueOnce(null);
    expect(await getFollowStatus("x", OWNER)).toBe("NONE");
    db.follow.findUnique.mockResolvedValueOnce({ status: "PENDING" });
    expect(await isAcceptedFollower("x", OWNER)).toBe(false);
    db.follow.findUnique.mockResolvedValueOnce({ status: "ACCEPTED" });
    expect(await isAcceptedFollower("x", OWNER)).toBe(true);
    expect(db.follow.findUnique).toHaveBeenLastCalledWith({
      where: { followerId_followeeId: { followerId: "x", followeeId: OWNER } },
      select: { status: true },
    });
  });

  it("loadAccountAccess batches owners and the viewer's follows", async () => {
    db.user.findMany.mockResolvedValue([
      { id: "a", profileVisibility: "PUBLIC" },
      { id: "b", profileVisibility: "PRIVATE" },
    ]);
    db.follow.findMany.mockResolvedValue([{ followeeId: "b", status: "ACCEPTED" }]);
    const map = await loadAccountAccess({ id: "v", role: "USER" }, ["a", "b", "a", "gone"]);
    expect(db.user.findMany).toHaveBeenCalledWith({ where: { id: { in: ["a", "b", "gone"] } }, select: { id: true, profileVisibility: true } });
    expect(db.follow.findMany).toHaveBeenCalledWith({
      where: { followerId: "v", followeeId: { in: ["a", "b", "gone"] } },
      select: { followeeId: true, status: true },
    });
    expect(Object.fromEntries(map)).toEqual({
      a: { ownerProfileVisibility: "PUBLIC", viewerFollowStatus: "NONE" },
      b: { ownerProfileVisibility: "PRIVATE", viewerFollowStatus: "ACCEPTED" },
      gone: { ownerProfileVisibility: "PRIVATE", viewerFollowStatus: "NONE" },
    });
  });

  it("loadAccountAccess does not query for no owners, nor follows for anonymous viewers", async () => {
    expect((await loadAccountAccess(null, [])).size).toBe(0);
    expect(db.user.findMany).not.toHaveBeenCalled();
    db.user.findMany.mockResolvedValue([{ id: "a", profileVisibility: "PRIVATE" }]);
    await loadAccountAccess(null, ["a"]);
    expect(db.follow.findMany).not.toHaveBeenCalled();
  });

  it("resolveViewer loads id and role from the database", async () => {
    expect(await resolveViewer(undefined)).toBeNull();
    db.user.findUnique.mockResolvedValueOnce({ id: "u", role: "ADMIN", bannedAt: null, sessionsValidAfter: null });
    expect(await resolveViewer("u")).toEqual({ id: "u", role: "ADMIN" });
    expect(db.user.findUnique).toHaveBeenCalledWith({
      where: { id: "u" },
      select: { id: true, role: true, bannedAt: true, sessionsValidAfter: true },
    });
  });

  it("resolveViewer treats suspended accounts and signed-out sessions as a signed-out visitor", async () => {
    db.user.findUnique.mockResolvedValueOnce(null);
    expect(await resolveViewer("gone")).toBeNull();
    db.user.findUnique.mockResolvedValueOnce({ id: "m", role: "MODERATOR", bannedAt: new Date(), sessionsValidAfter: null });
    expect(await resolveViewer("m")).toBeNull();
    const reset = { id: "u", role: "USER", bannedAt: null, sessionsValidAfter: new Date(2000) };
    db.user.findUnique.mockResolvedValueOnce(reset);
    expect(await resolveViewer("u", 1000)).toBeNull();
    db.user.findUnique.mockResolvedValueOnce(reset);
    expect(await resolveViewer("u", 2000)).toEqual({ id: "u", role: "USER" });
    // Without a session issue time (no session at hand) only the ban is checked.
    db.user.findUnique.mockResolvedValueOnce(reset);
    expect(await resolveViewer("u")).toEqual({ id: "u", role: "USER" });
  });
});

describe("Prisma builders", () => {
  const live = { visibility: "PUBLIC", deletedAt: null, hiddenAt: null };
  const forUser = (id: string) => ({
    OR: [{ profileVisibility: "PUBLIC" }, { id }, { followers: { some: { followerId: id, status: "ACCEPTED" } } }],
  });

  it("listedVehicleWhere: anonymous -> PUBLIC accounts only", () => {
    expect(listedVehicleWhere(null)).toEqual({ ...live, createdBy: { profileVisibility: "PUBLIC" } });
    expect(ownerVisibleToViewerWhere(undefined)).toEqual({ profileVisibility: "PUBLIC" });
  });

  it("listedVehicleWhere: signed-in users -> PUBLIC accounts, their own, and ACCEPTED follows", () => {
    for (const kind of ["stranger", "pending", "follower", "owner"] as const) {
      const viewer = viewers[kind].viewer;
      expect(listedVehicleWhere(viewer)).toEqual({ ...live, createdBy: forUser(viewer.id) });
    }
  });

  it("listedVehicleWhere: moderators and admins keep their reach (no account condition)", () => {
    expect(listedVehicleWhere(viewers.moderator.viewer)).toEqual(live);
    expect(listedVehicleWhere(viewers.admin.viewer)).toEqual(live);
    expect(ownerVisibleToViewerWhere(viewers.admin.viewer)).toBeUndefined();
  });

  it("listedContentWhere filters events/photos through their vehicle", () => {
    expect(listedContentWhere(null)).toEqual({ hiddenAt: null, vehicle: listedVehicleWhere(null) });
    expect(listedContentWhere(viewers.follower.viewer)).toEqual({ hiddenAt: null, vehicle: listedVehicleWhere(viewers.follower.viewer) });
  });

  it("contentCountSelect counts hidden content only when asked", () => {
    expect(contentCountSelect(true)).toEqual({ select: { events: true, photos: true } });
    expect(contentCountSelect(false)).toEqual({
      select: { events: { where: { hiddenAt: null } }, photos: { where: { hiddenAt: null } } },
    });
  });
});

describe("listedVehicleSql", () => {
  const base = `v."visibility" = 'PUBLIC' AND v."deletedAt" IS NULL AND v."hiddenAt" IS NULL`;

  it("anonymous: base conditions and a PUBLIC owner, no parameters", () => {
    const sql = listedVehicleSql(null);
    expect(sql.sql.startsWith(base)).toBe(true);
    expect(sql.sql).toContain(`o."profileVisibility" = 'PUBLIC'`);
    expect(sql.sql).not.toContain(`"Follow"`);
    expect(sql.values).toEqual([]);
  });

  it("signed-in: own vehicles, PUBLIC owners or ACCEPTED follows, viewer id bound as a parameter", () => {
    const sql = listedVehicleSql(viewers.pending.viewer);
    expect(sql.sql.startsWith(base)).toBe(true);
    expect(sql.sql).toContain(`v."createdByUserId" = ?`);
    expect(sql.sql).toContain(`f."followerId" = ?`);
    expect(sql.sql).toContain(`f."status" = 'ACCEPTED'`);
    expect(sql.values).toEqual(["pending", "pending"]);
  });

  it("moderators: base conditions only", () => {
    expect(listedVehicleSql(viewers.moderator.viewer).sql).toBe(base);
  });
});
