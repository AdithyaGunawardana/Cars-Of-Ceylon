import { afterEach, describe, expect, it, vi } from "vitest";

const vehicleFindMany = vi.hoisted(() => vi.fn());
const userFindMany = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({
  prisma: { vehicle: { findMany: vehicleFindMany }, user: { findMany: userFindMany } },
}));

import { publiclyIndexable } from "@/lib/seo";
import robots from "./robots";
import sitemap from "./sitemap";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("sitemap", () => {
  it("lists static pages plus vehicles and owners, URLs built from the site origin", async () => {
    vi.stubEnv("AUTH_URL", "https://example.test/some/path");
    const d = new Date("2026-01-01");
    vehicleFindMany.mockResolvedValue([{ id: "v1", updatedAt: d }]);
    userFindMany.mockResolvedValue([{ id: "u1", updatedAt: d }]);
    const out = await sitemap();
    expect(out.map((e) => e.url)).toEqual([
      "https://example.test",
      "https://example.test/vehicles",
      "https://example.test/vehicles/v1",
      "https://example.test/users/u1",
    ]);
  });

  it("queries only PUBLIC, non-hidden, non-deleted vehicles of PUBLIC accounts", async () => {
    vehicleFindMany.mockResolvedValue([]);
    userFindMany.mockResolvedValue([]);
    await sitemap();
    expect(vehicleFindMany.mock.calls[0][0].where).toEqual(publiclyIndexable);
    // Anonymous view: vehicles of private accounts are never indexable (lib/visibility.ts).
    expect(publiclyIndexable).toEqual({
      visibility: "PUBLIC",
      deletedAt: null,
      hiddenAt: null,
      createdBy: { profileVisibility: "PUBLIC" },
    });
  });

  it("lists only non-banned users who own an indexable vehicle", async () => {
    vehicleFindMany.mockResolvedValue([]);
    userFindMany.mockResolvedValue([]);
    await sitemap();
    expect(userFindMany.mock.calls[0][0].where).toEqual({
      bannedAt: null,
      vehicles: { some: publiclyIndexable },
    });
  });

  it("caps each query at 5000 rows", async () => {
    vehicleFindMany.mockResolvedValue([]);
    userFindMany.mockResolvedValue([]);
    await sitemap();
    expect(vehicleFindMany.mock.calls[0][0].take).toBe(5000);
    expect(userFindMany.mock.calls[0][0].take).toBe(5000);
  });
});

describe("robots", () => {
  it("disallows api and private pages, allows the rest, points at the sitemap", () => {
    vi.stubEnv("AUTH_URL", "https://example.test");
    const r = robots();
    expect(r.rules).toEqual({
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/account", "/moderation", "/login", "/register"],
    });
    expect(r.sitemap).toBe("https://example.test/sitemap.xml");
  });
});
