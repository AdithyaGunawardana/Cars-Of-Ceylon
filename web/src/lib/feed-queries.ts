import { prisma } from "@/lib/prisma";
import { withReadUrls } from "@/lib/read-url";
import { listedContentWhere, listedVehicleWhere, resolveViewer } from "@/lib/visibility";

export type FeedItem =
  | { kind: "VEHICLE"; id: string; createdAt: Date; actor: { id: string; name: string | null }; vehicle: FeedVehicle }
  | { kind: "EVENT"; id: string; createdAt: Date; actor: { id: string; name: string | null }; vehicle: FeedVehicle; title: string; eventType: string }
  | { kind: "PHOTO"; id: string; createdAt: Date; actor: { id: string; name: string | null }; vehicle: FeedVehicle; url: string; caption: string | null };

type FeedVehicle = { id: string; manufacturer: string; model: string; year: number };

const vehicleSelect = { id: true, manufacturer: true, model: true, year: true } as const;
const actorSelect = { id: true, name: true } as const;

// Recent activity (new vehicles, timeline events, photos) from people the user follows (ACCEPTED follows only),
// newest first, limited to what this user may see (lib/visibility.ts): that also drops events/photos a followed
// person added to somebody else's vehicle the user may not see.
// Each source is over-fetched to `page * pageSize` so the merged list can be sliced for any page.
// `issuedAt` (Session.issuedAt) lets a suspended or signed-out session read only what a signed-out visitor could.
export async function listFollowFeed(userId: string, page: number, pageSize: number, issuedAt?: number) {
  const [follows, viewer] = await Promise.all([
    prisma.follow.findMany({ where: { followerId: userId, status: "ACCEPTED" }, select: { followeeId: true } }),
    resolveViewer(userId, issuedAt),
  ]);
  const followeeIds = follows.map((follow) => follow.followeeId);
  if (followeeIds.length === 0) {
    return { items: [] as FeedItem[], pagination: { page, pageSize, total: 0, totalPages: 0 }, followingCount: 0 };
  }

  // Banned authors are dropped, as is anything this viewer may not see.
  const author = { in: followeeIds };
  const authorFilter = { user: { bannedAt: null } };
  const take = page * pageSize;
  const vehicleWhere = { AND: [listedVehicleWhere(viewer), { createdByUserId: author, createdBy: { bannedAt: null } }] };
  const contentWhere = listedContentWhere(viewer);

  const [vehicles, events, photos, vehicleTotal, eventTotal, photoTotal] = await Promise.all([
    prisma.vehicle.findMany({
      where: vehicleWhere,
      orderBy: { createdAt: "desc" },
      take,
      select: { ...vehicleSelect, createdAt: true, createdBy: { select: actorSelect } },
    }),
    prisma.vehicleEvent.findMany({
      where: { userId: author, type: { not: "CREATED" }, ...contentWhere, ...authorFilter },
      orderBy: { createdAt: "desc" },
      take,
      select: { id: true, title: true, type: true, createdAt: true, user: { select: actorSelect }, vehicle: { select: vehicleSelect } },
    }),
    prisma.vehiclePhoto.findMany({
      where: { userId: author, ...contentWhere, ...authorFilter },
      orderBy: { createdAt: "desc" },
      take,
      select: { id: true, url: true, storageKey: true, caption: true, createdAt: true, user: { select: actorSelect }, vehicle: { select: vehicleSelect } },
    }),
    prisma.vehicle.count({ where: vehicleWhere }),
    prisma.vehicleEvent.count({ where: { userId: author, type: { not: "CREATED" }, ...contentWhere, ...authorFilter } }),
    prisma.vehiclePhoto.count({ where: { userId: author, ...contentWhere, ...authorFilter } }),
  ]);

  const signedPhotos = await withReadUrls(photos);

  const merged: FeedItem[] = [
    ...vehicles.map((v): FeedItem => ({
      kind: "VEHICLE",
      id: v.id,
      createdAt: v.createdAt,
      actor: v.createdBy,
      vehicle: { id: v.id, manufacturer: v.manufacturer, model: v.model, year: v.year },
    })),
    ...events.map((e): FeedItem => ({
      kind: "EVENT",
      id: e.id,
      createdAt: e.createdAt,
      actor: e.user,
      vehicle: e.vehicle,
      title: e.title,
      eventType: e.type,
    })),
    ...signedPhotos.map((p): FeedItem => ({
      kind: "PHOTO",
      id: p.id,
      createdAt: p.createdAt,
      actor: p.user,
      vehicle: p.vehicle,
      url: p.url,
      caption: p.caption,
    })),
  ].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id));

  const total = vehicleTotal + eventTotal + photoTotal;
  return {
    items: merged.slice((page - 1) * pageSize, page * pageSize),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
    followingCount: followeeIds.length,
  };
}
