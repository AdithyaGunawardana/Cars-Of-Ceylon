import { Prisma } from "@prisma/client";
import { canViewVehicle as canViewVehicleRecord, isModerator, type Role } from "@/lib/authz";
import { prisma } from "@/lib/prisma";

// The single source of truth for "who may see which vehicle" (and, through the vehicle, its events and photos).
//
// Effective rule for viewer V, owner O, vehicle X (moderators/admins keep exactly the reach they always had):
// - X deleted                                   -> moderators/admins only
// - X hidden by a moderator                     -> O, moderators/admins
// - X.visibility = PRIVATE                      -> O, moderators/admins
// - X PUBLIC and O.profileVisibility = PUBLIC   -> everyone
// - X PUBLIC and O.profileVisibility = PRIVATE  -> O, moderators/admins, and V with an ACCEPTED follow of O
// Anyone else must get exactly what they would get for a vehicle that does not exist (404 / absent from lists).
//
// Lists, counts, search, feed and SEO only ever contain *listed* vehicles: PUBLIC, not hidden, not deleted, and
// passing the account rule for the viewer. A viewer's own PRIVATE/hidden vehicles are not listed in public lists
// (owner-only pages and the owner's own profile show them).

export type ProfileVisibilityValue = "PUBLIC" | "PRIVATE";
export type FollowStatusValue = "NONE" | "PENDING" | "ACCEPTED";

// Who is looking. `null` is a signed-out visitor. Always load `role` from the database (resolveViewer).
export type Viewer = { id: string; role: Role } | null;

// Account-level facts about the vehicle owner, from the viewer's point of view.
export type AccountAccess = { ownerProfileVisibility: ProfileVisibilityValue; viewerFollowStatus: FollowStatusValue };

export type VehicleVisibilityFacts = {
  visibility: "PUBLIC" | "PRIVATE";
  createdByUserId: string;
  deletedAt?: Date | null;
  hiddenAt?: Date | null;
};

// --- Pure rules -------------------------------------------------------------------------------------------------

// Account-level gate: may `viewer` see the (otherwise public) content of the account `ownerId`?
export function canViewAccountContent(viewer: Viewer | undefined, ownerId: string, access: AccountAccess) {
  if (access.ownerProfileVisibility === "PUBLIC") return true;
  if (!viewer) return false;
  if (viewer.id === ownerId || isModerator(viewer)) return true;
  return access.viewerFollowStatus === "ACCEPTED";
}

// Full effective rule for one vehicle when the vehicle row, its owner's profileVisibility and the viewer's follow
// status are already known.
export function canViewVehicleWith(viewer: Viewer | undefined, vehicle: VehicleVisibilityFacts, access: AccountAccess) {
  // Vehicle-level part (deleted / hidden / PRIVATE) is unchanged and lives in lib/authz.ts.
  if (!canViewVehicleRecord(viewer, vehicle)) return false;
  return canViewAccountContent(viewer, vehicle.createdByUserId, access);
}

// --- Lookups ----------------------------------------------------------------------------------------------------

// Loads the viewer's identity and role from the database (never trust a cached session role).
// A suspended account, and a session issued before the account's sessionsValidAfter (password reset), read exactly like
// a signed-out visitor: no owner, moderator or ACCEPTED-follower reach. This matches requireSession (writes), mobile
// token refresh and people search (lib/user-search.ts), so a ban or a reset cuts access to private-account content at once.
// `issuedAt` is the session's issue time in ms (Session.issuedAt); pass it whenever a session is at hand.
export async function resolveViewer(userId: string | null | undefined, issuedAt?: number): Promise<Viewer> {
  if (!userId) return null;
  const account = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, bannedAt: true, sessionsValidAfter: true },
  });
  if (!account || account.bannedAt) return null;
  if (issuedAt !== undefined && account.sessionsValidAfter && issuedAt < account.sessionsValidAfter.getTime()) return null;
  return { id: account.id, role: account.role };
}

// The viewer behind an optional session (getAuthSession()); see resolveViewer.
export function viewerFromSession(session: { user?: { id?: string | null } | null; issuedAt?: number } | null | undefined) {
  return resolveViewer(session?.user?.id, session?.issuedAt);
}

// "NONE" when there is no follow row (or no viewer).
export async function getFollowStatus(followerId: string | null | undefined, followeeId: string): Promise<FollowStatusValue> {
  if (!followerId || followerId === followeeId) return "NONE";
  const row = await prisma.follow.findUnique({
    where: { followerId_followeeId: { followerId, followeeId } },
    select: { status: true },
  });
  return row ? row.status : "NONE";
}

export async function isAcceptedFollower(followerId: string | null | undefined, followeeId: string) {
  return (await getFollowStatus(followerId, followeeId)) === "ACCEPTED";
}

// Account access for many owners at once (two queries). Unknown owners are treated as PRIVATE with no follow.
export async function loadAccountAccess(viewer: Viewer | undefined, ownerIds: string[]): Promise<Map<string, AccountAccess>> {
  const unique = [...new Set(ownerIds)];
  const result = new Map<string, AccountAccess>();
  if (unique.length === 0) return result;
  const [owners, follows] = await Promise.all([
    prisma.user.findMany({ where: { id: { in: unique } }, select: { id: true, profileVisibility: true } }),
    viewer
      ? prisma.follow.findMany({
          where: { followerId: viewer.id, followeeId: { in: unique } },
          select: { followeeId: true, status: true },
        })
      : Promise.resolve([] as { followeeId: string; status: "PENDING" | "ACCEPTED" }[]),
  ]);
  const visibilityById = new Map(owners.map((owner) => [owner.id, owner.profileVisibility]));
  const statusById = new Map(follows.map((follow) => [follow.followeeId, follow.status]));
  for (const id of unique) {
    result.set(id, {
      ownerProfileVisibility: visibilityById.get(id) ?? "PRIVATE",
      viewerFollowStatus: statusById.get(id) ?? "NONE",
    });
  }
  return result;
}

// Full effective rule for one vehicle row; loads the owner's account facts only when they can change the answer.
// Detail pages, GET /api/vehicles/:id, report creation and similar single-record paths use this.
export async function viewerCanSeeVehicle(viewer: Viewer | undefined, vehicle: VehicleVisibilityFacts): Promise<boolean> {
  if (!canViewVehicleRecord(viewer, vehicle)) return false;
  if (viewer && (viewer.id === vehicle.createdByUserId || isModerator(viewer))) return true;
  const access = (await loadAccountAccess(viewer, [vehicle.createdByUserId])).get(vehicle.createdByUserId)!;
  return canViewVehicleWith(viewer, vehicle, access);
}

// --- Prisma builders --------------------------------------------------------------------------------------------

// Account condition on Vehicle.createdBy for this viewer; `undefined` when no condition is needed (moderators).
export function ownerVisibleToViewerWhere(viewer: Viewer | undefined): Prisma.UserWhereInput | undefined {
  if (isModerator(viewer)) return undefined;
  if (!viewer) return { profileVisibility: "PUBLIC" };
  return {
    OR: [
      { profileVisibility: "PUBLIC" },
      { id: viewer.id },
      { followers: { some: { followerId: viewer.id, status: "ACCEPTED" } } },
    ],
  };
}

// "Vehicles this viewer can see in lists". Uses the keys visibility, deletedAt, hiddenAt and createdBy: when adding
// conditions on any of those, combine with `{ AND: [listedVehicleWhere(viewer), extra] }` instead of spreading.
export function listedVehicleWhere(viewer: Viewer | undefined): Prisma.VehicleWhereInput {
  const owner = ownerVisibleToViewerWhere(viewer);
  return {
    visibility: "PUBLIC",
    deletedAt: null,
    hiddenAt: null,
    ...(owner ? { createdBy: owner } : {}),
  };
}

// Relation filter for VehicleEvent / VehiclePhoto lists and counts: visible content of listed vehicles.
export function listedContentWhere(viewer: Viewer | undefined) {
  return { hiddenAt: null, vehicle: listedVehicleWhere(viewer) } satisfies Prisma.VehicleEventWhereInput &
    Prisma.VehiclePhotoWhereInput;
}

// `_count` select for event/photo counts on a vehicle row the viewer is already allowed to see. Only people who can
// manage the vehicle (owner, moderators) count moderator-hidden content.
export function contentCountSelect(includeHidden: boolean) {
  return includeHidden
    ? ({ select: { events: true, photos: true } } as const)
    : ({ select: { events: { where: { hiddenAt: null } }, photos: { where: { hiddenAt: null } } } } as const);
}

// --- Raw SQL ----------------------------------------------------------------------------------------------------

// The listedVehicleWhere rule as a SQL condition over a "Vehicle" row aliased `v` (for $queryRaw search).
// Plain AND-ed column conditions plus EXISTS subqueries, so it can be appended to a final WHERE without
// affecting index use of other arms.
export function listedVehicleSql(viewer: Viewer | undefined): Prisma.Sql {
  const base = Prisma.sql`v."visibility" = 'PUBLIC' AND v."deletedAt" IS NULL AND v."hiddenAt" IS NULL`;
  if (isModerator(viewer)) return base;
  const publicOwner = Prisma.sql`EXISTS (SELECT 1 FROM "User" o WHERE o."id" = v."createdByUserId" AND o."profileVisibility" = 'PUBLIC')`;
  if (!viewer) return Prisma.sql`${base} AND ${publicOwner}`;
  return Prisma.sql`${base} AND (
    v."createdByUserId" = ${viewer.id}
    OR ${publicOwner}
    OR EXISTS (
      SELECT 1 FROM "Follow" f
      WHERE f."followeeId" = v."createdByUserId" AND f."followerId" = ${viewer.id} AND f."status" = 'ACCEPTED'
    )
  )`;
}
