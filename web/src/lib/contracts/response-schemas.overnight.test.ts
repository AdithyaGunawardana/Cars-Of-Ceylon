import { describe, expect, it } from "vitest";
import {
  eventWireSchema,
  paginationWireSchema,
  photoWireSchema,
  profileWireSchema,
  reportListWireSchema,
  reportResponseWireSchema,
  reportWireSchema,
  vehicleDetailResponseWireSchema,
  vehicleDetailWireSchema,
  vehicleListWireSchema,
  vehicleSummaryResponseWireSchema,
  vehicleSummaryWireSchema,
} from "@/lib/contracts/response-schemas";

const ok = (s: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) => s.safeParse(v).success;
const D = "2026-01-01T00:00:00.000Z";
const user = { id: "u", name: null };
const vehicleFields = {
  id: "v", uniqueIdentifier: "VIN", licensePlate: null, manufacturer: "M", model: "X", year: 2000, description: null,
  attributes: {}, visibility: "PUBLIC", deletedAt: null, deletedById: null, hiddenAt: null, createdAt: D, updatedAt: D,
  createdByUserId: "u",
};
const summary = { ...vehicleFields, createdBy: user, _count: { photos: 0, events: 0 } };
const event = {
  id: "e", vehicleId: "v", userId: "u", type: "NOTE", title: "t", details: null, occurredAt: null, sourceUrl: null,
  hiddenAt: null, createdAt: D, updatedAt: D,
};
const photo = { id: "p", vehicleId: "v", userId: "u", uploader: { id: "u", name: "U" }, storageKey: "k", url: "https://a.test/p", caption: null, hiddenAt: null, createdAt: D };
const pagination = { page: 1, pageSize: 1, total: 0, totalPages: 0 };
const report = {
  id: "r", vehicleId: "v", createdById: "u", moderatedById: null, moderatedAt: null, reason: "x", status: "PENDING",
  createdAt: D, updatedAt: D,
  vehicle: { id: "v", uniqueIdentifier: "VIN", manufacturer: "M", model: "X", year: 2000 },
  createdBy: user,
};

/** Every wire schema must accept a valid sample and reject an unknown key at the top level. */
const samples: [string, { safeParse: (v: unknown) => { success: boolean } }, unknown][] = [
  ["paginationWireSchema", paginationWireSchema, pagination],
  ["eventWireSchema", eventWireSchema, event],
  ["photoWireSchema", photoWireSchema, photo],
  ["vehicleSummaryWireSchema", vehicleSummaryWireSchema, summary],
  ["vehicleDetailWireSchema", vehicleDetailWireSchema, { ...vehicleFields, createdBy: user, events: [event], photos: [photo] }],
  ["vehicleListWireSchema", vehicleListWireSchema, { items: [summary], pagination }],
  ["vehicleDetailResponseWireSchema", vehicleDetailResponseWireSchema, { vehicle: { ...vehicleFields, createdBy: user, events: [], photos: [] } }],
  ["vehicleSummaryResponseWireSchema", vehicleSummaryResponseWireSchema, { vehicle: summary }],
  ["reportWireSchema", reportWireSchema, report],
  ["reportListWireSchema", reportListWireSchema, { items: [report], pagination }],
  ["reportResponseWireSchema", reportResponseWireSchema, { report }],
  [
    "profileWireSchema",
    profileWireSchema,
    {
      user: { id: "u", name: null, email: null, image: null, profile: null, profileVisibility: "PUBLIC" },
      stats: { vehicleCount: 0, followerCount: 0, followingCount: 0 },
      relationship: { isSelf: false, isFollowing: false, followStatus: "NONE" },
      locked: false,
      vehicles: [{ ...vehicleFields, _count: { photos: 0, events: 0 } }],
    },
  ],
];

describe.each(samples)("%s", (_name, schema, sample) => {
  it("accepts a valid sample", () => expect(schema.safeParse(sample).success).toBe(true));
  it("rejects unknown top-level keys (strict)", () => expect(ok(schema, { ...(sample as object), leak: 1 })).toBe(false));
  it("rejects an empty object", () => expect(ok(schema, {})).toBe(false));
});

describe("paginationWireSchema bounds", () => {
  it("page/pageSize >= 1, total/totalPages >= 0, ints", () => {
    expect(ok(paginationWireSchema, { ...pagination, page: 0 })).toBe(false);
    expect(ok(paginationWireSchema, { ...pagination, pageSize: 0 })).toBe(false);
    expect(ok(paginationWireSchema, { ...pagination, total: -1 })).toBe(false);
    expect(ok(paginationWireSchema, { ...pagination, totalPages: -1 })).toBe(false);
    expect(ok(paginationWireSchema, { ...pagination, page: 1.5 })).toBe(false);
  });
});

describe("nested strictness and formats", () => {
  it("rejects leaked fields in nested objects", () => {
    expect(ok(vehicleSummaryWireSchema, { ...summary, createdBy: { ...user, email: "a@b.test" } })).toBe(false);
    expect(ok(vehicleSummaryWireSchema, { ...summary, _count: { photos: 0, events: 0, x: 1 } })).toBe(false);
    expect(ok(reportWireSchema, { ...report, vehicle: { ...report.vehicle, extra: 1 } })).toBe(false);
  });
  it("dates must be ISO datetimes", () => {
    expect(ok(vehicleSummaryWireSchema, { ...summary, createdAt: "yesterday" })).toBe(false);
    expect(ok(vehicleSummaryWireSchema, { ...summary, deletedAt: D })).toBe(true);
    expect(ok(eventWireSchema, { ...event, occurredAt: "2026-01-01" })).toBe(false);
  });
  it("enums", () => {
    expect(ok(vehicleSummaryWireSchema, { ...summary, visibility: "HIDDEN" })).toBe(false);
    expect(ok(eventWireSchema, { ...event, type: "OTHER" })).toBe(false);
    for (const type of ["CREATED", "OWNERSHIP_CHANGE", "SERVICE", "ACCIDENT", "MODIFICATION", "INSPECTION", "NOTE"]) {
      expect(ok(eventWireSchema, { ...event, type })).toBe(true);
    }
    expect(ok(reportWireSchema, { ...report, status: "OPEN" })).toBe(false);
  });
  it("photo url must be a url; ids non-empty", () => {
    expect(ok(photoWireSchema, { ...photo, url: "nope" })).toBe(false);
    expect(ok(photoWireSchema, { ...photo, id: "" })).toBe(false);
  });
  it("report moderatedBy optional/nullable", () => {
    expect(ok(reportWireSchema, { ...report, moderatedBy: null })).toBe(true);
    expect(ok(reportWireSchema, { ...report, moderatedBy: user })).toBe(true);
    expect(ok(reportWireSchema, { ...report, moderatedBy: { id: "" , name: null } })).toBe(false);
  });
  it("profile moderator-only fields optional, role enum", () => {
    const p = samples.find((s) => s[0] === "profileWireSchema")![2] as { user: object };
    const withUser = (u: object) => ({ ...p, user: { ...p.user, ...u } });
    expect(ok(profileWireSchema, withUser({ bannedAt: null, role: "ADMIN" }))).toBe(true);
    expect(ok(profileWireSchema, withUser({ bannedAt: D }))).toBe(true);
    expect(ok(profileWireSchema, withUser({ role: "ROOT" }))).toBe(false);
    expect(ok(profileWireSchema, withUser({ password: "x" }))).toBe(false);
  });
});
