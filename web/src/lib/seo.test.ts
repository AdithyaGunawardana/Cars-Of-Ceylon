import { describe, expect, it, vi } from "vitest";

const findFirst = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: { vehicle: { findFirst } } }));

import { getPublicVehicleSeo, publiclyIndexable, truncate } from "./seo";

describe("seo", () => {
  it("truncate leaves short text and shortens long text with an ellipsis", () => {
    expect(truncate("short", 10)).toBe("short");
    expect(truncate("hello world again", 10)).toBe("hello wor...");
  });

  it("queries only publicly indexable vehicles", async () => {
    findFirst.mockResolvedValue(null);
    await getPublicVehicleSeo("v1");
    expect(findFirst.mock.calls[0][0].where).toEqual({ id: "v1", ...publiclyIndexable });
  });

  it("counts only visible events and photos, so hidden content does not leak into OG images", async () => {
    findFirst.mockResolvedValue(null);
    await getPublicVehicleSeo("v1");
    expect(findFirst.mock.lastCall![0].select._count).toEqual({
      select: { events: { where: { hiddenAt: null } }, photos: { where: { hiddenAt: null } } },
    });
  });
});
