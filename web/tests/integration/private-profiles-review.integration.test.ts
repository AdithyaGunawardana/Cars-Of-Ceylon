import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PATCH as patchAccount } from "@/app/api/account/route";
import { GET as getProfile } from "@/app/api/users/[id]/route";
import { POST as follow } from "@/app/api/users/[id]/follow/route";
import { GET as searchPeople } from "@/app/api/users/route";
import { GET as getVehicle } from "@/app/api/vehicles/[id]/route";
import { GET as listVehicles } from "@/app/api/vehicles/route";
import { profileWireSchema, userSearchWireSchema, vehicleListWireSchema } from "@/lib/contracts/response-schemas";
import { actAs, call, createUser, createVehicle, db, expectSchema, resetState, type TestUser } from "../support/harness";

// Security review of public/private profiles: regression tests for problems found by trying to break the rule in
// lib/visibility.ts (suspended or signed-out viewers, races in the follow flow, existence oracles on write paths).

let owner: TestUser; // PRIVATE account
let follower: TestUser; // ACCEPTED follower of owner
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
