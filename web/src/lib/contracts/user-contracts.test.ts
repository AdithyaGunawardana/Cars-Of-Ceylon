import { describe, expect, it } from "vitest";
import {
  accountResponseSchema,
  avatarFinalizeSchema,
  avatarUploadUrlSchema,
  changePasswordSchema,
  confirmEmailSchema,
  followMutationResponseSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  updateAccountSchema,
  userIdParamsSchema,
  userProfileResponseSchema,
  userProfileSchema,
  userProfileVehicleSchema,
} from "@/lib/contracts/user-contracts";

const ok = (s: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) => s.safeParse(v).success;

describe("updateAccountSchema", () => {
  it("accepts valid partial updates", () => {
    expect(ok(updateAccountSchema, { name: "Ab" })).toBe(true);
    expect(ok(updateAccountSchema, { bio: "" })).toBe(true);
  });
  it("name 2..100 after trim", () => {
    expect(ok(updateAccountSchema, { name: "A" })).toBe(false);
    expect(ok(updateAccountSchema, { name: " A " })).toBe(false);
    expect(ok(updateAccountSchema, { name: "a".repeat(100) })).toBe(true);
    expect(ok(updateAccountSchema, { name: "a".repeat(101) })).toBe(false);
  });
  it("bio max 500", () => {
    expect(ok(updateAccountSchema, { bio: "a".repeat(500) })).toBe(true);
    expect(ok(updateAccountSchema, { bio: "a".repeat(501) })).toBe(false);
  });
  it("image accepts http(s) url, empty string, null; rejects others", () => {
    for (const image of ["https://a.test/x.png", "http://a.test", "", null]) expect(ok(updateAccountSchema, { image })).toBe(true);
    for (const image of ["javascript:alert(1)", "ftp://a.test/x", "nope"]) expect(ok(updateAccountSchema, { image })).toBe(false);
  });
  it("image url max 500", () => {
    const url = (n: number) => "https://a.test/" + "a".repeat(n - "https://a.test/".length);
    expect(ok(updateAccountSchema, { image: url(500) })).toBe(true);
    expect(ok(updateAccountSchema, { image: url(501) })).toBe(false);
  });
  it("rejects empty object and unknown keys (strict)", () => {
    expect(ok(updateAccountSchema, {})).toBe(false);
    expect(ok(updateAccountSchema, { name: "Ab", role: "ADMIN" })).toBe(false);
  });
});

describe("changePasswordSchema", () => {
  const base = { currentPassword: "oldpass", newPassword: "newpass12" };
  it("accepts valid", () => expect(ok(changePasswordSchema, base)).toBe(true));
  it("currentPassword 1..128", () => {
    expect(ok(changePasswordSchema, { ...base, currentPassword: "" })).toBe(false);
    expect(ok(changePasswordSchema, { ...base, currentPassword: "a" })).toBe(true);
    expect(ok(changePasswordSchema, { ...base, currentPassword: "a".repeat(128) })).toBe(true);
    expect(ok(changePasswordSchema, { ...base, currentPassword: "a".repeat(129) })).toBe(false);
  });
  it("newPassword 8..128", () => {
    expect(ok(changePasswordSchema, { ...base, newPassword: "a".repeat(7) })).toBe(false);
    expect(ok(changePasswordSchema, { ...base, newPassword: "a".repeat(8) })).toBe(true);
    expect(ok(changePasswordSchema, { ...base, newPassword: "a".repeat(128) })).toBe(true);
    expect(ok(changePasswordSchema, { ...base, newPassword: "a".repeat(129) })).toBe(false);
  });
  it("new must differ from current, error on newPassword", () => {
    const r = changePasswordSchema.safeParse({ currentPassword: "samepass1", newPassword: "samepass1" });
    expect(!r.success && r.error.issues[0].path).toEqual(["newPassword"]);
  });
  it("strict and required", () => {
    expect(ok(changePasswordSchema, { ...base, extra: 1 })).toBe(false);
    expect(ok(changePasswordSchema, { currentPassword: "x" })).toBe(false);
  });
});

describe("avatar schemas", () => {
  it("avatarUploadUrlSchema", () => {
    const base = { fileType: "image/png", fileSize: 1 };
    expect(ok(avatarUploadUrlSchema, base)).toBe(true);
    expect(ok(avatarUploadUrlSchema, { ...base, fileType: "" })).toBe(false);
    expect(ok(avatarUploadUrlSchema, { ...base, fileType: "a".repeat(100) })).toBe(true);
    expect(ok(avatarUploadUrlSchema, { ...base, fileType: "a".repeat(101) })).toBe(false);
    expect(ok(avatarUploadUrlSchema, { ...base, fileSize: 0 })).toBe(false);
    expect(ok(avatarUploadUrlSchema, { ...base, fileSize: 1.5 })).toBe(false);
  });
  it("avatarFinalizeSchema storageKey 1..300", () => {
    expect(ok(avatarFinalizeSchema, { storageKey: "" })).toBe(false);
    expect(ok(avatarFinalizeSchema, { storageKey: "a".repeat(300) })).toBe(true);
    expect(ok(avatarFinalizeSchema, { storageKey: "a".repeat(301) })).toBe(false);
    expect(ok(avatarFinalizeSchema, {})).toBe(false);
  });
});

describe("password reset and email verification", () => {
  it("forgotPasswordSchema trims and lowercases email", () => {
    const r = forgotPasswordSchema.safeParse({ email: "  A@B.Test " });
    expect(r.success && r.data.email).toBe("a@b.test");
    expect(ok(forgotPasswordSchema, { email: "nope" })).toBe(false);
    expect(ok(forgotPasswordSchema, {})).toBe(false);
  });
  it("token 20..200 (reset and confirm)", () => {
    for (const s of [confirmEmailSchema, resetPasswordSchema]) {
      const extra = s === resetPasswordSchema ? { password: "password1" } : {};
      expect(ok(s, { ...extra, token: "a".repeat(19) })).toBe(false);
      expect(ok(s, { ...extra, token: "a".repeat(20) })).toBe(true);
      expect(ok(s, { ...extra, token: "a".repeat(200) })).toBe(true);
      expect(ok(s, { ...extra, token: "a".repeat(201) })).toBe(false);
    }
  });
  it("resetPasswordSchema password 8..128", () => {
    const token = "a".repeat(20);
    expect(ok(resetPasswordSchema, { token, password: "a".repeat(7) })).toBe(false);
    expect(ok(resetPasswordSchema, { token, password: "a".repeat(8) })).toBe(true);
    expect(ok(resetPasswordSchema, { token, password: "a".repeat(128) })).toBe(true);
    expect(ok(resetPasswordSchema, { token, password: "a".repeat(129) })).toBe(false);
    expect(ok(resetPasswordSchema, { token })).toBe(false);
  });
});

describe("profile response schemas", () => {
  const vehicle = { id: "1", uniqueIdentifier: "u", manufacturer: "M", model: "X", year: 2000, visibility: "PUBLIC" };
  it("userIdParamsSchema", () => {
    expect(ok(userIdParamsSchema, { id: "a" })).toBe(true);
    expect(ok(userIdParamsSchema, { id: "" })).toBe(false);
  });
  it("userProfileSchema nullable optionals, passthrough, email/image validated", () => {
    expect(ok(userProfileSchema, { id: "1" })).toBe(true);
    expect(ok(userProfileSchema, { id: "1", name: null, email: null, image: null, profile: null })).toBe(true);
    expect(ok(userProfileSchema, { id: "1", email: "nope" })).toBe(false);
    expect(ok(userProfileSchema, { id: "1", image: "nope" })).toBe(false);
    expect(ok(userProfileSchema, { id: "" })).toBe(false);
    const r = userProfileSchema.safeParse({ id: "1", extra: 1 });
    expect(r.success && r.data).toMatchObject({ extra: 1 });
  });
  it("userProfileVehicleSchema year 1886..2100 and visibility enum", () => {
    expect(ok(userProfileVehicleSchema, vehicle)).toBe(true);
    expect(ok(userProfileVehicleSchema, { ...vehicle, year: 1885 })).toBe(false);
    expect(ok(userProfileVehicleSchema, { ...vehicle, year: 1886 })).toBe(true);
    expect(ok(userProfileVehicleSchema, { ...vehicle, year: 2100 })).toBe(true);
    expect(ok(userProfileVehicleSchema, { ...vehicle, year: 2101 })).toBe(false);
    expect(ok(userProfileVehicleSchema, { ...vehicle, year: 2000.5 })).toBe(false);
    expect(ok(userProfileVehicleSchema, { ...vehicle, visibility: "HIDDEN" })).toBe(false);
    expect(ok(userProfileVehicleSchema, { ...vehicle, manufacturer: "" })).toBe(false);
  });
  it("userProfileResponseSchema", () => {
    const base = {
      user: { id: "1" },
      stats: { vehicleCount: 0, followerCount: 0, followingCount: 0 },
      relationship: { isSelf: true, isFollowing: false },
      vehicles: [vehicle],
    };
    expect(ok(userProfileResponseSchema, base)).toBe(true);
    expect(ok(userProfileResponseSchema, { ...base, stats: { ...base.stats, followerCount: -1 } })).toBe(false);
    expect(ok(userProfileResponseSchema, { ...base, relationship: { isSelf: true } })).toBe(false);
    expect(ok(userProfileResponseSchema, { ...base, vehicles: undefined })).toBe(false);
  });
  it("followMutationResponseSchema", () => {
    expect(ok(followMutationResponseSchema, { following: true })).toBe(true);
    expect(ok(followMutationResponseSchema, { following: "yes" })).toBe(false);
  });
  it("accountResponseSchema", () => {
    const user = { id: "1", name: null, email: "a@b.test", image: null, bio: null, emailVerified: false };
    expect(ok(accountResponseSchema, { user })).toBe(true);
    expect(ok(accountResponseSchema, { user: { ...user, email: "nope" } })).toBe(false);
    expect(ok(accountResponseSchema, { user: { ...user, name: undefined } })).toBe(false);
    expect(ok(accountResponseSchema, { user: { ...user, emailVerified: "no" } })).toBe(false);
  });
});

describe("userSearchQuerySchema", () => {
  it("trims q and applies paging defaults", async () => {
    const { userSearchQuerySchema } = await import("./user-contracts");
    expect(userSearchQuerySchema.parse({ q: "  ann " })).toEqual({ q: "ann", page: 1, pageSize: 20 });
    expect(userSearchQuerySchema.safeParse({ q: " a " }).success).toBe(false);
    expect(userSearchQuerySchema.safeParse({ q: "ab", pageSize: "51" }).success).toBe(false);
  });
});
