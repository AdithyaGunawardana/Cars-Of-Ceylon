import { beforeEach, describe, expect, it } from "vitest";
import { GET as searchUsers } from "@/app/api/users/route";
import { userSearchWireSchema } from "@/lib/contracts/response-schemas";
import { actAs, call, createUser, createVehicle, db, expectSchema, resetState } from "../support/harness";

async function search(query: Record<string, string | number>) {
  const res = await call(searchUsers, { query });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return expectSchema(userSearchWireSchema, res.body);
}

async function names(query: Record<string, string | number>) {
  return (await search(query)).items.map((item) => item.name);
}

describe("user search (real Postgres)", () => {
  beforeEach(resetState);

  it("matches names case-insensitively as substrings, prefix matches first, then name and id", async () => {
    await createUser("USER", "Nimal");
    await createUser("USER", "Sunimal Silva");
    await createUser("USER", "Kamal");
    await createUser("USER", "Nimalzz");
    expect(await names({ q: "nimal" })).toEqual(["Nimal", "Nimalzz", "Sunimal Silva"]);
    expect(await names({ q: "  KAM  " })).toEqual(["Kamal"]);
    expect(await names({ q: "zzzz" })).toEqual([]);
  });

  it("treats LIKE wildcards literally", async () => {
    await createUser("USER", "Plain Name");
    await createUser("USER", "100% Racer");
    await createUser("USER", "under_score");
    await createUser("USER", "underXscore");
    expect(await names({ q: "%%" })).toEqual([]);
    expect(await names({ q: "__" })).toEqual([]);
    expect(await names({ q: "0%" })).toEqual(["100% Racer"]);
    expect(await names({ q: "r_s" })).toEqual(["under_score"]);
    expect(await names({ q: "\\\\" })).toEqual([]);
  });

  it("returns only public fields, counts public vehicles and followers, and truncates the bio", async () => {
    const owner = await createUser("USER", "Counted Person");
    const fan = await createUser("USER", "Some Fan");
    await db.user.update({ where: { id: owner.id }, data: { profile: { bio: "b".repeat(300) } } });
    await createVehicle(owner);
    await createVehicle(owner, { visibility: "PRIVATE" });
    await createVehicle(owner, { hiddenAt: new Date() });
    await createVehicle(owner, { deletedAt: new Date(), deletedById: owner.id });
    await db.follow.create({ data: { followerId: fan.id, followeeId: owner.id, status: "ACCEPTED" } });

    const { items } = await search({ q: "Counted" });
    expect(items).toHaveLength(1);
    expect(Object.keys(items[0]!).sort()).toEqual(["bio", "followerCount", "id", "image", "name", "vehicleCount"]);
    expect(items[0]).toMatchObject({ id: owner.id, vehicleCount: 1, followerCount: 1, image: null });
    expect(items[0]!.bio).toHaveLength(160);
  });

  it("hides suspended accounts and email matches from anonymous and regular viewers", async () => {
    const banned = await createUser("USER", "Banned Driver");
    await db.user.update({ where: { id: banned.id }, data: { bannedAt: new Date(), banReason: "spam" } });
    const active = await createUser("USER", "Active Driver");

    expect(await names({ q: "Driver" })).toEqual(["Active Driver"]);
    expect(await names({ q: active.email })).toEqual([]);

    const regular = await createUser("USER", "Regular Viewer");
    actAs(regular);
    expect(await names({ q: "Driver" })).toEqual(["Active Driver"]);
    expect(await names({ q: banned.email })).toEqual([]);
  });

  it("lets moderators and admins see suspended accounts, match by email and read the email", async () => {
    const banned = await createUser("USER", "Banned Driver");
    await db.user.update({ where: { id: banned.id }, data: { bannedAt: new Date() } });
    const active = await createUser("USER", "Active Driver");

    for (const role of ["MODERATOR", "ADMIN"] as const) {
      const moderator = await createUser(role, `Mod ${role}`);
      actAs(moderator);
      const { items } = await search({ q: "Driver" });
      expect(items.map((item) => item.name)).toEqual(["Active Driver", "Banned Driver"]);
      expect(items.find((item) => item.id === banned.id)).toMatchObject({ banned: true, email: banned.email });
      expect(items.find((item) => item.id === active.id)).toMatchObject({ email: active.email });
      expect(items.find((item) => item.id === active.id)).not.toHaveProperty("banned");

      const byEmail = await search({ q: active.email.toUpperCase() });
      expect(byEmail.items.map((item) => item.id)).toEqual([active.id]);
    }
  });

  it("gives a suspended moderator no extra reach", async () => {
    const moderator = await createUser("MODERATOR", "Suspended Mod");
    await db.user.update({ where: { id: moderator.id }, data: { bannedAt: new Date() } });
    const other = await createUser("USER", "Other Person");
    actAs(moderator);
    // Banned sessions are treated as signed out: no email matching.
    expect(await names({ q: other.email })).toEqual([]);
  });

  it("paginates with stable ordering and a correct total", async () => {
    for (let i = 1; i <= 5; i++) await createUser("USER", `Pager ${String(i).padStart(2, "0")}`);
    const first = await search({ q: "Pager", page: 1, pageSize: 2 });
    expect(first.pagination).toEqual({ page: 1, pageSize: 2, total: 5, totalPages: 3 });
    expect(first.items.map((item) => item.name)).toEqual(["Pager 01", "Pager 02"]);
    expect((await search({ q: "Pager", page: 3, pageSize: 2 })).items.map((item) => item.name)).toEqual(["Pager 05"]);
    expect((await search({ q: "Pager", page: 4, pageSize: 2 })).items).toEqual([]);
  });

  it("rejects invalid queries", async () => {
    for (const query of [{ page: 1 } as Record<string, string | number>, { q: "a" }, { q: "x".repeat(101) }, { q: "ab", pageSize: 51 }]) {
      expect((await call(searchUsers, { query })).status).toBe(400);
    }
  });
});
