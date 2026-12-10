import { describe, expect, it, vi } from "vitest";

// Pure-function tests: keep Prisma (which requires DATABASE_URL) out of the import graph.
const vehicleMock = vi.hoisted(() => ({ findMany: vi.fn(), count: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { vehicle: vehicleMock } }));

import { buildPublicVehicleWhere, listPublicVehicles, parseVehicleListParams } from "@/lib/vehicle-queries";

describe("listPublicVehicles", () => {
  it("counts only visible events and photos, so hidden content does not leak into public lists", async () => {
    vehicleMock.findMany.mockResolvedValue([]);
    vehicleMock.count.mockResolvedValue(0);
    await listPublicVehicles({ page: 1, pageSize: 20 } as Parameters<typeof listPublicVehicles>[0]);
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
    const where = buildPublicVehicleWhere({ page: 1, pageSize: 20, search: "CAB" });
    expect(where.visibility).toBe("PUBLIC");
    expect(where.OR).toHaveLength(2);
  });
});
