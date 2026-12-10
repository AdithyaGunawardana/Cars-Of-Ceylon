import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as getAccount, PATCH as patchAccount } from "@/app/api/account/route";
import { GET as listRequests } from "@/app/api/account/follow-requests/route";
import { PATCH as actOnRequest } from "@/app/api/account/follow-requests/[followerId]/route";
import { DELETE as removeFollower } from "@/app/api/account/followers/[followerId]/route";
import { GET as getFeed } from "@/app/api/feed/route";
import { GET as getProfile } from "@/app/api/users/[id]/route";
import { DELETE as unfollow, POST as follow } from "@/app/api/users/[id]/follow/route";
import { GET as getVehicle } from "@/app/api/vehicles/[id]/route";
import { GET as listVehicles } from "@/app/api/vehicles/route";
import {
  followMutationWireSchema,
  followRequestActionWireSchema,
  followRequestListWireSchema,
  profileWireSchema,
  vehicleListWireSchema,
} from "@/lib/contracts/response-schemas";
import { searchPublicVehicleIds } from "@/lib/vehicle-queries";
import { actAs, call, createUser, createVehicle, db, expectSchema, resetState, type TestUser } from "../support/harness";

// Real-database tests of the follow flow for public/private accounts: request, approval, revocation, visibility
// switching and cross-account safety. Read-path rules themselves are covered in private-profiles.integration.test.ts.

let owner: TestUser; // PRIVATE account
let publicOwner: TestUser;
let alice: TestUser;
let bob: TestUser;
let mallory: TestUser;
let vPub: { id: string }; // PUBLIC vehicle of the private account
let vPriv: { id: string }; // PRIVATE vehicle of the private account
let vOpen: { id: string }; // PUBLIC vehicle of the public account

const statusOf = async (followerId: string, followeeId: string) =>
  (await db.follow.findUnique({ where: { followerId_followeeId: { followerId, followeeId } } }))?.status ?? null;

const doFollow = (as: TestUser, target: TestUser) => {
  actAs(as);
  return call(follow, { method: "POST", params: { id: target.id } });
};
const doUnfollow = (as: TestUser, target: TestUser) => {
  actAs(as);
  return call(unfollow, { method: "DELETE", params: { id: target.id } });
};

async function visibleVehicleIds(as: TestUser | null) {
  actAs(as);
  const res = await call(listVehicles, { query: { pageSize: 50 } });
  return expectSchema(vehicleListWireSchema, res.body).items.map((item) => item.id).sort();
}

async function detailStatus(as: TestUser | null, id: string) {
  actAs(as);
  return (await call(getVehicle, { params: { id } })).status;
}

async function profileOf(as: TestUser | null, target: TestUser) {
  actAs(as);
  const res = await call(getProfile, { params: { id: target.id } });
  expect(res.status).toBe(200);
  return expectSchema(profileWireSchema, res.body);
}

beforeAll(async () => {
  await resetState();
  owner = await createUser("USER", "Flow Private Owner");
  publicOwner = await createUser("USER", "Flow Public Owner");
  alice = await createUser("USER", "Flow Alice");
  bob = await createUser("USER", "Flow Bob");
  mallory = await createUser("USER", "Flow Mallory");
  await db.user.update({ where: { id: owner.id }, data: { profileVisibility: "PRIVATE", profile: { bio: "Locked bio" } } });
  vPub = await createVehicle(owner, { manufacturer: "Flowmark", model: "PublicOnPrivate" });
  vPriv = await createVehicle(owner, { manufacturer: "Flowmark", model: "PrivateOnPrivate", visibility: "PRIVATE" });
  vOpen = await createVehicle(publicOwner, { manufacturer: "Flowmark", model: "OpenAccount" });
});

afterAll(resetState);

describe("following a public account", () => {
  it("is ACCEPTED immediately, idempotent, and shows in the feed", async () => {
    const first = await doFollow(alice, publicOwner);
    expect(first.status).toBe(200);
    expect(expectSchema(followMutationWireSchema, first.body)).toEqual({ following: true, status: "ACCEPTED" });
    expect(await statusOf(alice.id, publicOwner.id)).toBe("ACCEPTED");

    const again = await doFollow(alice, publicOwner);
    expect(again.body).toEqual({ following: true, status: "ACCEPTED" });

    await db.vehicleEvent.create({ data: { vehicleId: vOpen.id, userId: publicOwner.id, type: "NOTE", title: "Open account news" } });
    actAs(alice);
    const feed = await call(getFeed, { query: { pageSize: 50 } });
    expect((feed.body.items as { title?: string }[]).some((item) => item.title === "Open account news")).toBe(true);

    const profile = await profileOf(alice, publicOwner);
    expect(profile).toMatchObject({ locked: false, relationship: { isFollowing: true, followStatus: "ACCEPTED" } });
    expect(profile.stats.followerCount).toBe(1);
  });

  it("cannot follow yourself and unknown users give 404", async () => {
    expect((await doFollow(alice, alice)).status).toBe(400);
    actAs(alice);
    expect((await call(follow, { method: "POST", params: { id: "c00000000000000000000000" } })).status).toBe(404);
  });

  it("requires a session", async () => {
    actAs(null);
    expect((await call(follow, { method: "POST", params: { id: publicOwner.id } })).status).toBe(401);
  });
});

describe("request, approve, revoke on a private account", () => {
  it("a stranger's follow is PENDING and grants nothing", async () => {
    const res = await doFollow(alice, owner);
    expect(res.status).toBe(200);
    expect(expectSchema(followMutationWireSchema, res.body)).toEqual({ following: false, status: "PENDING" });
    expect(await statusOf(alice.id, owner.id)).toBe("PENDING");

    // Repeating it keeps PENDING and creates no second row.
    expect((await doFollow(alice, owner)).body).toEqual({ following: false, status: "PENDING" });
    expect(await db.follow.count({ where: { followerId: alice.id, followeeId: owner.id } })).toBe(1);

    expect(await detailStatus(alice, vPub.id)).toBe(404);
    expect(await detailStatus(alice, vPriv.id)).toBe(404);
    expect(await visibleVehicleIds(alice)).toEqual([vOpen.id]);
    expect(await searchPublicVehicleIds("PublicOnPrivate", { id: alice.id, role: "USER" })).toEqual([]);

    const profile = await profileOf(alice, owner);
    expect(profile).toMatchObject({
      locked: true,
      vehicles: [],
      stats: { vehicleCount: 0, followerCount: 0 },
      relationship: { isFollowing: false, followStatus: "PENDING" },
    });
    expect(profile.user).toMatchObject({ name: "Flow Private Owner", profileVisibility: "PRIVATE", profile: { bio: "Locked bio" } });
    expect(JSON.stringify(profile)).not.toMatch(/Flowmark|PublicOnPrivate/);
  });

  it("the owner lists the pending request (newest first, with pendingCount)", async () => {
    await doFollow(bob, owner);
    actAs(owner);
    const res = await call(listRequests, { query: { pageSize: 50 } });
    expect(res.status).toBe(200);
    const body = expectSchema(followRequestListWireSchema, res.body);
    expect(body.pendingCount).toBe(2);
    expect(body.pagination.total).toBe(2);
    expect(body.items.map((item) => item.followerId)).toEqual([bob.id, alice.id]);
    expect(body.items[0]).toMatchObject({ name: "Flow Bob", image: null });

    const page = expectSchema(followRequestListWireSchema, (await call(listRequests, { query: { pageSize: 1, page: 2 } })).body);
    expect(page.items.map((item) => item.followerId)).toEqual([alice.id]);
    expect(page.pendingCount).toBe(2);
  });

  it("excludes suspended requesters", async () => {
    const banned = await createUser("USER", "Flow Banned");
    await doFollow(banned, owner);
    await db.user.update({ where: { id: banned.id }, data: { bannedAt: new Date() } });
    actAs(owner);
    const body = expectSchema(followRequestListWireSchema, (await call(listRequests, { query: { pageSize: 50 } })).body);
    expect(body.items.map((item) => item.followerId)).not.toContain(banned.id);
    expect(body.pendingCount).toBe(2);
    await db.follow.deleteMany({ where: { followerId: banned.id } });
  });

  it("accept grants the PUBLIC vehicles but never the PRIVATE ones", async () => {
    actAs(owner);
    const res = await call(actOnRequest, { method: "PATCH", params: { followerId: alice.id }, json: { action: "accept" } });
    expect(res.status).toBe(200);
    expectSchema(followRequestActionWireSchema, res.body);
    expect(await statusOf(alice.id, owner.id)).toBe("ACCEPTED");

    expect(await detailStatus(alice, vPub.id)).toBe(200);
    expect(await detailStatus(alice, vPriv.id)).toBe(404);
    expect(await visibleVehicleIds(alice)).toEqual([vOpen.id, vPub.id].sort());
    expect(await searchPublicVehicleIds("PublicOnPrivate", { id: alice.id, role: "USER" })).toEqual([vPub.id]);
    expect(await searchPublicVehicleIds("PrivateOnPrivate", { id: alice.id, role: "USER" })).toEqual([]);

    const profile = await profileOf(alice, owner);
    expect(profile).toMatchObject({ locked: false, relationship: { isFollowing: true, followStatus: "ACCEPTED" } });
    expect(profile.vehicles.map((vehicle) => vehicle.id)).toEqual([vPub.id]);
    expect(profile.stats).toMatchObject({ vehicleCount: 1, followerCount: 1 });

    // Re-following an accepted follow is not downgraded.
    expect((await doFollow(alice, owner)).body).toEqual({ following: true, status: "ACCEPTED" });
    expect(await statusOf(alice.id, owner.id)).toBe("ACCEPTED");

    // The accepted follower is no longer in the request list; the badge count shrinks.
    actAs(owner);
    const list = expectSchema(followRequestListWireSchema, (await call(listRequests)).body);
    expect(list.items.map((item) => item.followerId)).toEqual([bob.id]);
    expect(list.pendingCount).toBe(1);
  });

  it("accepting twice or acting on a missing request is 404", async () => {
    actAs(owner);
    expect((await call(actOnRequest, { method: "PATCH", params: { followerId: alice.id }, json: { action: "accept" } })).status).toBe(404);
    expect((await call(actOnRequest, { method: "PATCH", params: { followerId: alice.id }, json: { action: "decline" } })).status).toBe(404);
    expect(await statusOf(alice.id, owner.id)).toBe("ACCEPTED");
  });

  it("decline deletes the row and the requester can ask again", async () => {
    actAs(owner);
    const res = await call(actOnRequest, { method: "PATCH", params: { followerId: bob.id }, json: { action: "decline" } });
    expect(res.status).toBe(200);
    expect(await statusOf(bob.id, owner.id)).toBeNull();
    expect(await detailStatus(bob, vPub.id)).toBe(404);
    expect((await profileOf(bob, owner)).relationship.followStatus).toBe("NONE");

    expect((await doFollow(bob, owner)).body).toEqual({ following: false, status: "PENDING" });
  });

  it("removing a follower revokes access immediately", async () => {
    expect(await detailStatus(alice, vPub.id)).toBe(200);
    actAs(owner);
    const res = await call(removeFollower, { method: "DELETE", params: { followerId: alice.id } });
    expect(res.status).toBe(200);
    expectSchema(followRequestActionWireSchema, res.body);
    expect(await statusOf(alice.id, owner.id)).toBeNull();
    expect(await detailStatus(alice, vPub.id)).toBe(404);
    expect(await visibleVehicleIds(alice)).toEqual([vOpen.id]);
    expect((await profileOf(alice, owner)).locked).toBe(true);

    // Not a follower any more (and a merely PENDING requester is not a follower either): 404.
    actAs(owner);
    expect((await call(removeFollower, { method: "DELETE", params: { followerId: alice.id } })).status).toBe(404);
    expect((await call(removeFollower, { method: "DELETE", params: { followerId: bob.id } })).status).toBe(404);
    expect(await statusOf(bob.id, owner.id)).toBe("PENDING");
  });

  it("the requester can cancel a pending request and unfollow an accepted follow (idempotent)", async () => {
    const cancel = await doUnfollow(bob, owner);
    expect(cancel.status).toBe(200);
    expect(expectSchema(followMutationWireSchema, cancel.body)).toEqual({ following: false, status: null });
    expect(await statusOf(bob.id, owner.id)).toBeNull();
    expect((await doUnfollow(bob, owner)).status).toBe(200);

    await db.follow.create({ data: { followerId: alice.id, followeeId: owner.id, status: "ACCEPTED" } });
    expect(await detailStatus(alice, vPub.id)).toBe(200);
    expect((await doUnfollow(alice, owner)).body).toEqual({ following: false, status: null });
    expect(await detailStatus(alice, vPub.id)).toBe(404);
  });
});

describe("account visibility switching", () => {
  it("PRIVATE -> PUBLIC accepts every pending request in one go", async () => {
    await doFollow(alice, owner);
    await doFollow(bob, owner);
    expect(await detailStatus(alice, vPub.id)).toBe(404);

    actAs(owner);
    const res = await call(patchAccount, { method: "PATCH", json: { profileVisibility: "PUBLIC" } });
    expect(res.status).toBe(200);
    expect(res.body.user.profileVisibility).toBe("PUBLIC");
    expect(await statusOf(alice.id, owner.id)).toBe("ACCEPTED");
    expect(await statusOf(bob.id, owner.id)).toBe("ACCEPTED");
    expect(await detailStatus(mallory, vPub.id)).toBe(200);
    expect(await detailStatus(mallory, vPriv.id)).toBe(404);
    expect((await profileOf(mallory, owner)).locked).toBe(false);
  });

  it("PUBLIC -> PRIVATE keeps existing followers ACCEPTED and locks everyone else; GET /api/account reads it back", async () => {
    actAs(owner);
    const res = await call(patchAccount, { method: "PATCH", json: { profileVisibility: "PRIVATE" } });
    expect(res.status).toBe(200);
    expect(res.body.user.profileVisibility).toBe("PRIVATE");
    expect((await call(getAccount)).body.user.profileVisibility).toBe("PRIVATE");
    expect(await statusOf(alice.id, owner.id)).toBe("ACCEPTED");
    expect(await detailStatus(alice, vPub.id)).toBe(200);
    expect(await detailStatus(mallory, vPub.id)).toBe(404);
    expect((await profileOf(mallory, owner)).locked).toBe(true);

    // A bad value is rejected and changes nothing.
    expect((await call(patchAccount, { method: "PATCH", json: { profileVisibility: "FRIENDS" } })).status).toBe(400);
    expect((await db.user.findUnique({ where: { id: owner.id } }))!.profileVisibility).toBe("PRIVATE");
  });
});

describe("only the owner can act on their own followers and requests", () => {
  it("cross-account accept/decline/remove returns 404 and changes nothing", async () => {
    await db.follow.deleteMany({ where: { followeeId: owner.id } });
    await db.follow.createMany({
      data: [
        { followerId: bob.id, followeeId: owner.id, status: "PENDING" },
        { followerId: alice.id, followeeId: owner.id, status: "ACCEPTED" },
      ],
    });

    // Mallory has no followers or requests of their own: every attempt on "someone else's" rows finds nothing.
    actAs(mallory);
    expect((await call(actOnRequest, { method: "PATCH", params: { followerId: bob.id }, json: { action: "accept" } })).status).toBe(404);
    expect((await call(actOnRequest, { method: "PATCH", params: { followerId: bob.id }, json: { action: "decline" } })).status).toBe(404);
    expect((await call(removeFollower, { method: "DELETE", params: { followerId: alice.id } })).status).toBe(404);
    // The requester cannot approve themself either.
    actAs(bob);
    expect((await call(actOnRequest, { method: "PATCH", params: { followerId: bob.id }, json: { action: "accept" } })).status).toBe(404);
    expect(await statusOf(bob.id, owner.id)).toBe("PENDING");
    expect(await statusOf(alice.id, owner.id)).toBe("ACCEPTED");

    // Mallory's own lists never contain the owner's requests.
    actAs(mallory);
    const list = expectSchema(followRequestListWireSchema, (await call(listRequests)).body);
    expect(list).toMatchObject({ items: [], pendingCount: 0 });
  });

  it("all owner endpoints require a session", async () => {
    actAs(null);
    expect((await call(listRequests)).status).toBe(401);
    expect((await call(actOnRequest, { method: "PATCH", params: { followerId: bob.id }, json: { action: "accept" } })).status).toBe(401);
    expect((await call(removeFollower, { method: "DELETE", params: { followerId: alice.id } })).status).toBe(401);
    expect(await statusOf(bob.id, owner.id)).toBe("PENDING");
  });
});
