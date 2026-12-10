import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as listRequests } from "@/app/api/account/follow-requests/route";
import { PATCH as patchAccount } from "@/app/api/account/route";
import { GET as getProfile } from "@/app/api/users/[id]/route";
import { POST as follow } from "@/app/api/users/[id]/follow/route";
import { GET as searchPeople } from "@/app/api/users/route";
import { POST as createEvent } from "@/app/api/vehicles/[id]/events/route";
import { PATCH as patchPhoto } from "@/app/api/vehicles/[id]/photos/[photoId]/route";
import { POST as requestUploadUrl } from "@/app/api/vehicles/[id]/photos/upload-url/route";
import { GET as getVehicle, PATCH as patchVehicle } from "@/app/api/vehicles/[id]/route";
import { GET as listVehicles } from "@/app/api/vehicles/route";
import { profileWireSchema, userSearchWireSchema, vehicleListWireSchema } from "@/lib/contracts/response-schemas";
import { actAs, call, createUser, createVehicle, db, expectSchema, resetState, type TestUser } from "../support/harness";

// Security review of public/private profiles: regression tests for problems found by trying to break the rule in
// lib/visibility.ts (suspended or signed-out viewers, races in the follow flow, existence oracles on write paths).

let owner: TestUser; // PRIVATE account
let follower: TestUser; // ACCEPTED follower of owner
let stranger: TestUser;
let vPub: { id: string }; // PUBLIC vehicle of the private account
let vPriv: { id: string }; // PRIVATE vehicle of the private account

async function listedIds(as: TestUser | null, issuedAt?: number) {
  actAs(as, issuedAt);
  const res = await call(listVehicles, { query: { pageSize: 50 } });
  return expectSchema(vehicleListWireSchema, res.body).items.map((item) => item.id);
}

beforeAll(async () => {
  await resetState();
  owner = await createUser("USER", "Review Private Owner");
  follower = await createUser("USER", "Review Follower");
  stranger = await createUser("USER", "Review Stranger");
  await db.user.update({ where: { id: owner.id }, data: { profileVisibility: "PRIVATE" } });
  await db.follow.create({ data: { followerId: follower.id, followeeId: owner.id, status: "ACCEPTED" } });
  vPub = await createVehicle(owner, { manufacturer: "Reviewmark", model: "PublicOnPrivate" });
  vPriv = await createVehicle(owner, { manufacturer: "Reviewmark", model: "PrivateOnPrivate", visibility: "PRIVATE" });
});

afterAll(resetState);

describe("suspended and signed-out sessions read like a signed-out visitor", () => {
  it("a suspended ACCEPTED follower loses access everywhere, consistently with people search", async () => {
    // Sanity: before the ban the follower sees the vehicle.
    expect(await listedIds(follower)).toContain(vPub.id);

    await db.user.update({ where: { id: follower.id }, data: { bannedAt: new Date(), banReason: "harassment" } });
    try {
      expect(await listedIds(follower)).not.toContain(vPub.id);

      actAs(follower);
      expect((await call(getVehicle, { params: { id: vPub.id } })).status).toBe(404);

      actAs(follower);
      const profile = expectSchema(profileWireSchema, (await call(getProfile, { params: { id: owner.id } })).body);
      expect(profile.locked).toBe(true);
      expect(profile.vehicles).toEqual([]);

      actAs(follower);
      const search = await call(listVehicles, { query: { q: "PublicOnPrivate" } });
      expect(expectSchema(vehicleListWireSchema, search.body).items).toEqual([]);

      actAs(follower);
      const people = expectSchema(userSearchWireSchema, (await call(searchPeople, { query: { q: "Review Private" } })).body);
      expect(people.items[0]).toMatchObject({ id: owner.id, vehicleCount: 0 });
    } finally {
      await db.user.update({ where: { id: follower.id }, data: { bannedAt: null, banReason: null } });
    }
  });

  it("a suspended owner or moderator gets no reach beyond a signed-out visitor", async () => {
    const moderator = await createUser("MODERATOR", "Review Suspended Moderator");
    await db.user.updateMany({ where: { id: { in: [owner.id, moderator.id] } }, data: { bannedAt: new Date() } });
    try {
      for (const as of [owner, moderator]) {
        actAs(as);
        expect((await call(getVehicle, { params: { id: vPriv.id } })).status).toBe(404);
        expect(await listedIds(as)).not.toContain(vPub.id);
      }
    } finally {
      await db.user.updateMany({ where: { id: { in: [owner.id, moderator.id] } }, data: { bannedAt: null } });
    }
  });

  it("a session signed out by a password reset no longer carries the follower's access", async () => {
    const resetAt = new Date();
    await db.user.update({ where: { id: follower.id }, data: { sessionsValidAfter: resetAt } });
    try {
      const staleIssuedAt = resetAt.getTime() - 60_000;
      expect(await listedIds(follower, staleIssuedAt)).not.toContain(vPub.id);
      actAs(follower, staleIssuedAt);
      expect((await call(getVehicle, { params: { id: vPub.id } })).status).toBe(404);
      actAs(follower, staleIssuedAt);
      const profile = expectSchema(profileWireSchema, (await call(getProfile, { params: { id: owner.id } })).body);
      expect(profile.locked).toBe(true);

      // A session started after the reset keeps working.
      expect(await listedIds(follower, resetAt.getTime() + 1_000)).toContain(vPub.id);
    } finally {
      await db.user.update({ where: { id: follower.id }, data: { sessionsValidAfter: null } });
    }
  });
});

describe("follow request vs. PRIVATE -> PUBLIC switch race", () => {
  it("a follow that overlaps the switch never stays PENDING on a now-public account", async () => {
    const racer = await createUser("USER", "Review Racer");
    // The owner's PATCH runs in a transaction: it has already opened the account and accepted every pending request,
    // but has not committed yet when the follow request arrives.
    let followPromise: Promise<{ status: number }> | null = null;
    await db.$transaction(
      async (tx) => {
        await tx.user.update({ where: { id: owner.id }, data: { profileVisibility: "PUBLIC" } });
        await tx.follow.updateMany({ where: { followeeId: owner.id, status: "PENDING" }, data: { status: "ACCEPTED" } });
        actAs(racer);
        followPromise = call(follow, { method: "POST", params: { id: owner.id } });
        await new Promise((resolve) => setTimeout(resolve, 500));
      },
      { timeout: 10_000 },
    );
    expect((await followPromise!).status).toBe(200);
    const row = await db.follow.findUnique({ where: { followerId_followeeId: { followerId: racer.id, followeeId: owner.id } } });
    expect(row?.status).toBe("ACCEPTED");

    // Restore the private account for the remaining tests.
    actAs(owner);
    expect((await call(patchAccount, { method: "PATCH", json: { profileVisibility: "PRIVATE" } })).status).toBe(200);
    await db.follow.delete({ where: { followerId_followeeId: { followerId: racer.id, followeeId: owner.id } } });
  });
});

describe("write paths do not reveal vehicles the caller may not see", () => {
  const missing = "c00000000000000000000000";

  it.each([
    ["create event", () => call(createEvent, { json: { type: "NOTE", title: "probe" }, params: { id: vPub.id } }), () => call(createEvent, { json: { type: "NOTE", title: "probe" }, params: { id: missing } })],
    ["edit vehicle", () => call(patchVehicle, { method: "PATCH", json: { description: "probe" }, params: { id: vPub.id } }), () => call(patchVehicle, { method: "PATCH", json: { description: "probe" }, params: { id: missing } })],
    ["photo upload url", () => call(requestUploadUrl, { json: { fileName: "a.jpg", fileType: "image/jpeg", fileSize: 1000 }, params: { id: vPub.id } }), () => call(requestUploadUrl, { json: { fileName: "a.jpg", fileType: "image/jpeg", fileSize: 1000 }, params: { id: missing } })],
  ] as const)("%s on a private account's vehicle answers a stranger exactly like a missing vehicle", async (_name, onHidden, onMissing) => {
    actAs(stranger);
    const hidden = await onHidden();
    actAs(stranger);
    const absent = await onMissing();
    expect(hidden.status).toBe(absent.status);
    expect(hidden.body).toEqual(absent.body);
  });

  it("editing a photo of a private account's vehicle answers a stranger exactly like a missing photo", async () => {
    const photo = await db.vehiclePhoto.create({
      data: { vehicleId: vPub.id, userId: owner.id, storageKey: `vehicles/${vPub.id}/review.jpg`, url: "http://x/review.jpg" },
    });
    actAs(stranger);
    const hidden = await call(patchPhoto, { method: "PATCH", json: { caption: "probe" }, params: { id: vPub.id, photoId: photo.id } });
    actAs(stranger);
    const absent = await call(patchPhoto, { method: "PATCH", json: { caption: "probe" }, params: { id: vPub.id, photoId: missing } });
    expect(hidden.status).toBe(absent.status);
    expect(hidden.body).toEqual(absent.body);
  });

  it("an ACCEPTED follower who can see the vehicle still gets 403 when editing it", async () => {
    actAs(follower);
    expect((await call(patchVehicle, { method: "PATCH", json: { description: "probe" }, params: { id: vPub.id } })).status).toBe(403);
  });
});

describe("follow flow probes that hold", () => {
  it("re-sending a follow to a private account never downgrades an ACCEPTED follower", async () => {
    actAs(follower);
    const res = await call(follow, { method: "POST", params: { id: owner.id } });
    expect(res.body).toEqual({ following: true, status: "ACCEPTED" });
    expect((await db.follow.findUnique({ where: { followerId_followeeId: { followerId: follower.id, followeeId: owner.id } } }))?.status).toBe("ACCEPTED");
  });

  it("absurd pagination on the request list is rejected or empty, never a server error", async () => {
    actAs(owner);
    const queries: Record<string, string>[] = [{ page: "99999999999" }, { page: "-1" }, { pageSize: "51" }, { page: "1e3" }, { pageSize: "abc" }];
    for (const query of queries) {
      const res = await call(listRequests, { query });
      expect([200, 400]).toContain(res.status);
    }
  });
});
