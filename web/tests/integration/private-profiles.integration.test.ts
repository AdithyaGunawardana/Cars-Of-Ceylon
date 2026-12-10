import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as listOwnReports } from "@/app/api/account/reports/route";
import { GET as getFeed } from "@/app/api/feed/route";
import { POST as createReport } from "@/app/api/reports/route";
import { GET as getProfile } from "@/app/api/users/[id]/route";
import { GET as searchPeople } from "@/app/api/users/route";
import { GET as getVehicle } from "@/app/api/vehicles/[id]/route";
import { GET as listVehicles } from "@/app/api/vehicles/route";
import sitemap from "@/app/sitemap";
import {
  ownReportListWireSchema,
  userSearchWireSchema,
  vehicleDetailResponseWireSchema,
  vehicleListWireSchema,
} from "@/lib/contracts/response-schemas";
import { prisma as appPrisma } from "@/lib/prisma";
import { getPublicVehicleSeo } from "@/lib/seo";
import { searchPublicVehicleIds } from "@/lib/vehicle-queries";
import { listedContentWhere, listedVehicleWhere, type Viewer } from "@/lib/visibility";
import { actAs, call, createUser, createVehicle, db, expectSchema, resetState, type TestUser } from "../support/harness";

// Real-database leak tests for public/private profiles (lib/visibility.ts). Every read path is asked, as every viewer
// kind, for data it must not return. A leak is a failing assertion.

type Kind = "anonymous" | "stranger" | "pending" | "follower" | "owner" | "moderator";
const KINDS: Kind[] = ["anonymous", "stranger", "pending", "follower", "owner", "moderator"];

let users: Record<Exclude<Kind, "anonymous">, TestUser> & { publicOwner: TestUser };
let v: { publicAccount: { id: string }; privatePublic: { id: string }; privatePrivate: { id: string }; privateHidden: { id: string }; privateDeleted: { id: string } };

function userOf(kind: Kind): TestUser | null {
  return kind === "anonymous" ? null : users[kind];
}

function viewerOf(kind: Kind): Viewer {
  const user = userOf(kind);
  return user ? { id: user.id, role: user.role } : null;
}

// Listed vehicles (lists, search, counts, profile for non-owners) each viewer may see. A viewer's own PRIVATE or
// hidden vehicles are never in public lists.
const LISTED: Record<Kind, ("publicAccount" | "privatePublic")[]> = {
  anonymous: ["publicAccount"],
  stranger: ["publicAccount"],
  pending: ["publicAccount"],
  follower: ["publicAccount", "privatePublic"],
  owner: ["publicAccount", "privatePublic"],
  moderator: ["publicAccount", "privatePublic"],
};

// Vehicle detail: who gets 200 instead of the not-found answer.
const DETAIL: Record<keyof typeof v, Kind[]> = {
  publicAccount: KINDS,
  privatePublic: ["follower", "owner", "moderator"],
  privatePrivate: ["owner", "moderator"],
  privateHidden: ["owner", "moderator"],
  privateDeleted: ["moderator"],
};

const idsOf = (names: readonly (keyof typeof v)[]) => names.map((name) => v[name].id).sort();

beforeAll(async () => {
  await resetState();
  const publicOwner = await createUser("USER", "Visibility Public Owner");
  const owner = await createUser("USER", "Visibility Private Owner");
  const stranger = await createUser("USER", "Visibility Stranger");
  const pending = await createUser("USER", "Visibility Pending");
  const follower = await createUser("USER", "Visibility Follower");
  const moderator = await createUser("MODERATOR", "Visibility Moderator");
  users = { publicOwner, owner, stranger, pending, follower, moderator };

  await db.user.update({ where: { id: owner.id }, data: { profileVisibility: "PRIVATE" } });
  await db.follow.createMany({
    data: [
      { followerId: pending.id, followeeId: owner.id, status: "PENDING" },
      { followerId: follower.id, followeeId: owner.id, status: "ACCEPTED" },
      // Everyone follows the public owner and the moderator, so feeds are not trivially empty.
      ...[stranger, pending, follower].flatMap((user) => [
        { followerId: user.id, followeeId: publicOwner.id, status: "ACCEPTED" as const },
        { followerId: user.id, followeeId: moderator.id, status: "ACCEPTED" as const },
      ]),
    ],
  });

  v = {
    publicAccount: await createVehicle(publicOwner, { manufacturer: "Zephyr", model: "PublicAccount" }),
    privatePublic: await createVehicle(owner, { manufacturer: "Zephyr", model: "PrivateAccountPublic" }),
    privatePrivate: await createVehicle(owner, { manufacturer: "Zephyr", model: "PrivateAccountPrivate", visibility: "PRIVATE" }),
    privateHidden: await createVehicle(owner, { manufacturer: "Zephyr", model: "PrivateAccountHidden", hiddenAt: new Date() }),
    privateDeleted: await createVehicle(owner, {
      manufacturer: "Zephyr",
      model: "PrivateAccountDeleted",
      deletedAt: new Date(),
      deletedById: owner.id,
    }),
  };

  // Content on the private account's PUBLIC vehicle: by the owner, a moderator-hidden event, and an event a
  // followed (public) moderator added, which must not leak through the moderator's followers' feeds.
  await db.vehicleEvent.createMany({
    data: [
      { vehicleId: v.privatePublic.id, userId: owner.id, type: "SERVICE", title: "Quokka gearbox rebuild" },
      { vehicleId: v.privatePublic.id, userId: owner.id, type: "NOTE", title: "Hidden note", hiddenAt: new Date() },
      { vehicleId: v.privatePublic.id, userId: moderator.id, type: "NOTE", title: "Moderator note on private account" },
      { vehicleId: v.publicAccount.id, userId: publicOwner.id, type: "SERVICE", title: "Public account service" },
    ],
  });
  await db.vehiclePhoto.createMany({
    data: [
      { vehicleId: v.privatePublic.id, userId: owner.id, storageKey: `vehicles/${v.privatePublic.id}/a.jpg`, url: "http://x/a.jpg" },
      { vehicleId: v.publicAccount.id, userId: publicOwner.id, storageKey: `vehicles/${v.publicAccount.id}/b.jpg`, url: "http://x/b.jpg" },
    ],
  });
});

afterAll(resetState);

describe("private profiles: lists and search (real Postgres)", () => {
  it.each(KINDS)("GET /api/vehicles returns only what %s may see, with public counts", async (kind) => {
    actAs(userOf(kind));
    const res = await call(listVehicles, { query: { pageSize: 50 } });
    expect(res.status).toBe(200);
    const body = expectSchema(vehicleListWireSchema, res.body);
    expect(body.items.map((item) => item.id).sort()).toEqual(idsOf(LISTED[kind]));
    expect(body.pagination.total).toBe(LISTED[kind].length);
    const privatePublic = body.items.find((item) => item.id === v.privatePublic.id);
    // Moderator-hidden content is never counted in lists.
    if (privatePublic) expect(privatePublic._count).toEqual({ events: 2, photos: 1 });
  });

  it.each(KINDS)("text search (raw SQL and the API) returns only what %s may see", async (kind) => {
    const viewer = viewerOf(kind);
    expect((await searchPublicVehicleIds("Zephyr", viewer)).sort()).toEqual(idsOf(LISTED[kind]));
    // Timeline text of the private account's vehicle is only searchable by those who may see it.
    expect(await searchPublicVehicleIds("Quokka", viewer)).toEqual(LISTED[kind].includes("privatePublic") ? [v.privatePublic.id] : []);
    // Hidden, deleted and PRIVATE vehicles are never searchable, even for their owner.
    for (const model of ["PrivateAccountPrivate", "PrivateAccountHidden", "PrivateAccountDeleted"]) {
      expect(await searchPublicVehicleIds(model, viewer)).toEqual([]);
    }

    actAs(userOf(kind));
    for (const q of ["Zephyr", "Quokka"]) {
      for (const sort of ["relevance", "newest"]) {
        const res = await call(listVehicles, { query: { q, sort, pageSize: 50 } });
        expect(res.status).toBe(200);
        const ids = expectSchema(vehicleListWireSchema, res.body).items.map((item) => item.id);
        const allowed = new Set(idsOf(LISTED[kind]));
        expect(ids.every((id) => allowed.has(id)), `${kind} ${q} ${sort}: ${ids.join(",")}`).toBe(true);
      }
    }
  });

  it.each(KINDS)("event/photo relation filters and counts only include what %s may see", async (kind) => {
    const where = listedContentWhere(viewerOf(kind));
    const sees = LISTED[kind].includes("privatePublic");
    expect(await appPrisma.vehicleEvent.count({ where })).toBe(sees ? 3 : 1);
    expect(await appPrisma.vehiclePhoto.count({ where })).toBe(sees ? 2 : 1);
    expect(await appPrisma.vehicle.count({ where: listedVehicleWhere(viewerOf(kind)) })).toBe(LISTED[kind].length);
  });
});

describe("private profiles: vehicle detail (real Postgres)", () => {
  it.each(KINDS)("GET /api/vehicles/:id answers %s exactly like a missing vehicle when it may not see it", async (kind) => {
    actAs(userOf(kind));
    const missing = await call(getVehicle, { params: { id: "c00000000000000000000000" } });
    expect(missing.status).toBe(404);

    for (const name of Object.keys(DETAIL) as (keyof typeof v)[]) {
      const res = await call(getVehicle, { params: { id: v[name].id } });
      if (DETAIL[name].includes(kind)) {
        expect(res.status, `${kind} ${name}`).toBe(200);
        const { vehicle } = expectSchema(vehicleDetailResponseWireSchema, res.body);
        if (name === "privatePublic") {
          const titles = vehicle.events.map((event) => event.title);
          // Hidden events only for those who can manage the vehicle.
          expect(titles.includes("Hidden note")).toBe(kind === "owner" || kind === "moderator");
          expect(vehicle.photos).toHaveLength(1);
        }
      } else {
        expect(res.status, `${kind} ${name}`).toBe(404);
        expect(res.body).toEqual(missing.body);
        expect(JSON.stringify(res.body)).not.toMatch(/Zephyr|Quokka|PrivateAccount/);
      }
    }
  });

  it("metadata/OG lookups treat every non-public vehicle like a missing one", async () => {
    expect(await getPublicVehicleSeo(v.publicAccount.id)).not.toBeNull();
    for (const name of ["privatePublic", "privatePrivate", "privateHidden", "privateDeleted"] as const) {
      expect(await getPublicVehicleSeo(v[name].id)).toBeNull();
    }
  });

  it("reporting a vehicle the reporter may not see looks like a missing vehicle", async () => {
    for (const kind of ["stranger", "pending"] as const) {
      actAs(users[kind]);
      const res = await call(createReport, { json: { vehicleId: v.privatePublic.id, reason: "Looks wrong to me, please check" } });
      expect(res.status, kind).toBe(404);
    }
    actAs(users.follower);
    const ok = await call(createReport, { json: { vehicleId: v.privatePublic.id, reason: "Looks wrong to me, please check" } });
    expect(ok.status).toBe(201);
  });

  it("the account reports list hides a vehicle the reporter can no longer see", async () => {
    await db.report.create({ data: { vehicleId: v.privatePublic.id, createdById: users.pending.id, reason: "Reported earlier" } });
    actAs(users.pending);
    const res = await call(listOwnReports);
    expect(res.status).toBe(200);
    const body = expectSchema(ownReportListWireSchema, res.body);
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({ vehicleId: v.privatePublic.id, vehicle: null });
  });
});

describe("private profiles: profile, people search, feed and sitemap (real Postgres)", () => {
  it.each(KINDS)("GET /api/users/:id of the private account gives %s only what it may see", async (kind) => {
    actAs(userOf(kind));
    const res = await call(getProfile, { params: { id: users.owner.id } });
    expect(res.status).toBe(200);
    const ids = (res.body.vehicles as { id: string }[]).map((vehicle) => vehicle.id).sort();
    const expected =
      kind === "owner" || kind === "moderator"
        ? idsOf(["privatePublic", "privatePrivate", "privateHidden"])
        : kind === "follower"
          ? idsOf(["privatePublic"])
          : [];
    expect(ids).toEqual(expected);
    expect(res.body.stats).toEqual({ vehicleCount: expected.length, followerCount: 1, followingCount: 0 });
    expect(res.body.relationship.isFollowing).toBe(kind === "follower");
    if (expected.length === 0) expect(JSON.stringify(res.body)).not.toMatch(/Zephyr|Quokka/);
  });

  it("counts only ACCEPTED follows for the people a PENDING requester follows", async () => {
    actAs(null);
    const res = await call(getProfile, { params: { id: users.pending.id } });
    // pending: ACCEPTED follows of publicOwner and moderator; the PENDING request is not counted.
    expect(res.body.stats.followingCount).toBe(2);
  });

  it.each(KINDS)("people search lists the private account for %s with a vehicleCount it may see", async (kind) => {
    actAs(userOf(kind));
    const res = await call(searchPeople, { query: { q: "Visibility Private" } });
    expect(res.status).toBe(200);
    const { items } = expectSchema(userSearchWireSchema, res.body);
    expect(items.map((item) => item.id)).toEqual([users.owner.id]);
    expect(items[0]).toMatchObject({ vehicleCount: LISTED[kind].includes("privatePublic") ? 1 : 0, followerCount: 1 });
  });

  it.each(["stranger", "pending", "follower"] as const)("GET /api/feed for %s contains only visible activity", async (kind) => {
    actAs(users[kind]);
    const res = await call(getFeed, { query: { pageSize: 50 } });
    expect(res.status).toBe(200);
    const items = res.body.items as { kind: string; vehicle: { id: string }; title?: string }[];
    const vehicleIds = new Set(items.map((item) => item.vehicle.id));
    const sees = kind === "follower";
    expect(vehicleIds.has(v.publicAccount.id)).toBe(true);
    expect(vehicleIds.has(v.privatePublic.id)).toBe(sees);
    // Includes the followed moderator's event on the private account's vehicle only for those who may see it.
    expect(items.some((item) => item.title === "Moderator note on private account")).toBe(sees);
    for (const name of ["privatePrivate", "privateHidden", "privateDeleted"] as const) expect(vehicleIds.has(v[name].id)).toBe(false);
    expect(items.some((item) => item.title === "Hidden note")).toBe(false);
    // Totals never count what the items may not show.
    expect(res.body.pagination.total).toBe(items.length);
    expect(res.body.followingCount).toBe(sees ? 3 : 2);
  });

  it("sitemap lists no vehicle and no profile of the private account", async () => {
    const urls = (await sitemap()).map((entry) => entry.url);
    expect(urls.some((url) => url.endsWith(`/vehicles/${v.publicAccount.id}`))).toBe(true);
    expect(urls.some((url) => url.endsWith(`/users/${users.publicOwner.id}`))).toBe(true);
    for (const name of ["privatePublic", "privatePrivate", "privateHidden", "privateDeleted"] as const) {
      expect(urls.some((url) => url.includes(v[name].id))).toBe(false);
    }
    expect(urls.some((url) => url.includes(users.owner.id))).toBe(false);
  });
});
