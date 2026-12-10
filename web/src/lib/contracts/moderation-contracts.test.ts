import { describe, expect, it } from "vitest";
import {
  banUserRequestSchema,
  hideContentRequestSchema,
  moderationLogQuerySchema,
} from "@/lib/contracts/moderation-contracts";

const ok = (s: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) => s.safeParse(v).success;

describe("hideContentRequestSchema", () => {
  const base = { targetType: "VEHICLE", targetId: "v1", hidden: true, reason: "abc" };
  it("accepts valid input and each targetType", () => {
    for (const targetType of ["VEHICLE", "PHOTO", "EVENT"]) expect(ok(hideContentRequestSchema, { ...base, targetType })).toBe(true);
  });
  it("rejects bad enum, empty id, missing fields", () => {
    expect(ok(hideContentRequestSchema, { ...base, targetType: "USER" })).toBe(false);
    expect(ok(hideContentRequestSchema, { ...base, targetId: "" })).toBe(false);
    expect(ok(hideContentRequestSchema, { ...base, hidden: "yes" })).toBe(false);
    for (const k of Object.keys(base)) {
      const rest: Record<string, unknown> = { ...base };
      delete rest[k];
      expect(ok(hideContentRequestSchema, rest)).toBe(false);
    }
  });
  it("reason bounds 3..1000 after trim", () => {
    expect(ok(hideContentRequestSchema, { ...base, reason: "ab" })).toBe(false);
    expect(ok(hideContentRequestSchema, { ...base, reason: "  ab  " })).toBe(false);
    expect(ok(hideContentRequestSchema, { ...base, reason: "abc" })).toBe(true);
    expect(ok(hideContentRequestSchema, { ...base, reason: "a".repeat(1000) })).toBe(true);
    expect(ok(hideContentRequestSchema, { ...base, reason: "a".repeat(1001) })).toBe(false);
  });
  it("strips unknown keys (non-strict)", () => {
    const r = hideContentRequestSchema.safeParse({ ...base, extra: 1 });
    expect(r.success).toBe(true);
    expect(r.success && "extra" in r.data).toBe(false);
  });
});

describe("banUserRequestSchema", () => {
  it("requires a reason to ban, optional to unban", () => {
    expect(ok(banUserRequestSchema, { banned: true })).toBe(false);
    expect(ok(banUserRequestSchema, { banned: true, reason: "abc" })).toBe(true);
    expect(ok(banUserRequestSchema, { banned: false })).toBe(true);
    expect(ok(banUserRequestSchema, { banned: false, reason: "abc" })).toBe(true);
  });
  it("reports the error on the reason path", () => {
    const r = banUserRequestSchema.safeParse({ banned: true });
    expect(!r.success && r.error.issues[0].path).toEqual(["reason"]);
  });
  it("reason bounds 3..1000 and banned required", () => {
    expect(ok(banUserRequestSchema, { banned: false, reason: "ab" })).toBe(false);
    expect(ok(banUserRequestSchema, { banned: true, reason: "a".repeat(1000) })).toBe(true);
    expect(ok(banUserRequestSchema, { banned: true, reason: "a".repeat(1001) })).toBe(false);
    expect(ok(banUserRequestSchema, { reason: "abc" })).toBe(false);
  });
});

describe("moderationLogQuerySchema", () => {
  it("applies defaults", () => {
    expect(moderationLogQuerySchema.parse({})).toEqual({ page: 1, pageSize: 25 });
  });
  it("coerces strings and bounds page >= 1, pageSize 1..100", () => {
    expect(moderationLogQuerySchema.parse({ page: "2", pageSize: "100" })).toMatchObject({ page: 2, pageSize: 100 });
    expect(ok(moderationLogQuerySchema, { page: 0 })).toBe(false);
    expect(ok(moderationLogQuerySchema, { page: 1.5 })).toBe(false);
    expect(ok(moderationLogQuerySchema, { pageSize: 0 })).toBe(false);
    expect(ok(moderationLogQuerySchema, { pageSize: 1 })).toBe(true);
    expect(ok(moderationLogQuerySchema, { pageSize: 101 })).toBe(false);
  });
  it("validates action and targetType enums and targetId", () => {
    expect(ok(moderationLogQuerySchema, { action: "USER_BAN", targetType: "USER", targetId: "x" })).toBe(true);
    expect(ok(moderationLogQuerySchema, { action: "NOPE" })).toBe(false);
    expect(ok(moderationLogQuerySchema, { targetType: "NOPE" })).toBe(false);
    expect(ok(moderationLogQuerySchema, { targetId: "" })).toBe(false);
  });
});
