import { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";

// Pure-function tests: keep Prisma (which requires DATABASE_URL) out of the import graph.
const vehicleMock = vi.hoisted(() => ({ findMany: vi.fn(), count: vi.fn() }));
const queryRawMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: { vehicle: vehicleMock, $queryRaw: queryRawMock } }));

import { buildPublicVehicleWhere, listPublicVehicles, parseVehicleListParams, searchPublicVehicleIds } from "@/lib/vehicle-queries";

const user = { id: "u1", role: "USER" as const };
const moderator = { id: "m1", role: "MODERATOR" as const };

describe("listPublicVehicles", () => {
  it("counts only visible events and photos, so hidden content does not leak into public lists", async () => {
    vehicleMock.findMany.mockResolvedValue([]);
    vehicleMock.count.mockResolvedValue(0);
    await listPublicVehicles({ page: 1, pageSize: 20 } as Parameters<typeof listPublicVehicles>[0], null);
    expect(vehicleMock.findMany.mock.lastCall![0].include._count).toEqual({
      select: { events: { where: { hiddenAt: null } }, photos: { where: { hiddenAt: null } } },
    });
  });
});

describe("parseVehicleListParams", () => {
  it("drops blank form fields and applies defaults", () => {
    const result = parseVehicleListParams({ search: "", manufacturer: "  ", year: "", page: undefined });
    expect(result.success).toBe(true);
    expect(result.data).toEqual({ page: 1, pageSize: 20 });
  });

  it("trims and coerces values", () => {
    const result = parseVehicleListParams({ manufacturer: " Toyota ", year: "1998", page: "3" });
    expect(result.data).toMatchObject({ manufacturer: "Toyota", year: 1998, page: 3 });
  });

  it("fails on invalid values", () => {
    expect(parseVehicleListParams({ year: "abc" }).success).toBe(false);
    expect(parseVehicleListParams({ page: "0" }).success).toBe(false);
    expect(parseVehicleListParams({ pageSize: "500" }).success).toBe(false);
  });
});

describe("buildPublicVehicleWhere", () => {
  it("always restricts to PUBLIC and ORs search over id/plate", () => {
    const where = buildPublicVehicleWhere({ page: 1, pageSize: 20, search: "CAB" }, null);
    expect(where.visibility).toBe("PUBLIC");
    expect(where.OR).toHaveLength(2);
  });

  it("applies the account rule for the viewer (lib/visibility.ts)", () => {
    const query = { page: 1, pageSize: 20 };
    expect(buildPublicVehicleWhere(query, null)).toMatchObject({
      visibility: "PUBLIC",
      deletedAt: null,
      hiddenAt: null,
      createdBy: { profileVisibility: "PUBLIC" },
    });
    expect(buildPublicVehicleWhere(query, user).createdBy).toEqual({
      OR: [
        { profileVisibility: "PUBLIC" },
        { id: "u1" },
        { followers: { some: { followerId: "u1", status: "ACCEPTED" } } },
      ],
    });
    const forModerator = buildPublicVehicleWhere(query, moderator);
    expect(forModerator).toEqual({ visibility: "PUBLIC", deletedAt: null, hiddenAt: null });
  });
});

describe("searchPublicVehicleIds", () => {
  function lastSql() {
    const [strings, ...values] = queryRawMock.mock.lastCall! as [TemplateStringsArray, ...unknown[]];
    return Prisma.sql(strings, ...values);
  }

  it("restricts the final WHERE to what the viewer may see, keeping the GIN-backed arms unchanged", async () => {
    queryRawMock.mockResolvedValue([{ id: "v1" }]);
    expect(await searchPublicVehicleIds("corolla", null)).toEqual(["v1"]);
    const anon = lastSql();
    expect(anon.sql).toContain(`v."visibility" = 'PUBLIC' AND v."deletedAt" IS NULL AND v."hiddenAt" IS NULL`);
    expect(anon.sql).toContain(`o."profileVisibility" = 'PUBLIC'`);
    expect(anon.sql).not.toContain(`"Follow"`);
    // The hits CTE still matches the indexed expressions.
    expect(anon.sql).toContain(`v."manufacturer" ILIKE ?`);

    await searchPublicVehicleIds("corolla", user);
    const signedIn = lastSql();
    expect(signedIn.sql).toContain(`f."status" = 'ACCEPTED'`);
    expect(signedIn.values).toContain("u1");

    await searchPublicVehicleIds("corolla", moderator);
    const mod = lastSql();
    expect(mod.sql).toContain(`v."visibility" = 'PUBLIC'`);
    expect(mod.sql).not.toContain("profileVisibility");
  });
});
