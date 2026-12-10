import { describe, expect, it } from "vitest";
import {
  photoFinalizeRequestSchema,
  photoFinalizeSuccessSchema,
  photoIdParamsSchema,
  photoUploadUrlRequestSchema,
  photoUploadUrlSuccessSchema,
  photoVehicleParamsSchema,
  updatePhotoRequestSchema,
  updatePhotoSuccessSchema,
} from "@/lib/contracts/photo-contracts";

const ok = (s: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) => s.safeParse(v).success;

describe("params", () => {
  it("require non-empty ids", () => {
    expect(ok(photoVehicleParamsSchema, { id: "a" })).toBe(true);
    expect(ok(photoVehicleParamsSchema, { id: "" })).toBe(false);
    expect(ok(photoIdParamsSchema, { id: "a", photoId: "b" })).toBe(true);
    expect(ok(photoIdParamsSchema, { id: "a", photoId: "" })).toBe(false);
    expect(ok(photoIdParamsSchema, { id: "a" })).toBe(false);
  });
});

describe("photoUploadUrlRequestSchema", () => {
  const base = { fileName: "a.jpg", fileType: "image/jpeg", fileSize: 1 };
  it("accepts valid input", () => expect(ok(photoUploadUrlRequestSchema, base)).toBe(true));
  it("fileName 1..200 after trim", () => {
    expect(ok(photoUploadUrlRequestSchema, { ...base, fileName: "   " })).toBe(false);
    expect(ok(photoUploadUrlRequestSchema, { ...base, fileName: "a".repeat(200) })).toBe(true);
    expect(ok(photoUploadUrlRequestSchema, { ...base, fileName: "a".repeat(201) })).toBe(false);
  });
  it("fileType 1..100", () => {
    expect(ok(photoUploadUrlRequestSchema, { ...base, fileType: "" })).toBe(false);
    expect(ok(photoUploadUrlRequestSchema, { ...base, fileType: "a".repeat(100) })).toBe(true);
    expect(ok(photoUploadUrlRequestSchema, { ...base, fileType: "a".repeat(101) })).toBe(false);
  });
  it("fileSize int >= 1", () => {
    expect(ok(photoUploadUrlRequestSchema, { ...base, fileSize: 0 })).toBe(false);
    expect(ok(photoUploadUrlRequestSchema, { ...base, fileSize: 1.5 })).toBe(false);
    expect(ok(photoUploadUrlRequestSchema, { ...base, fileSize: "1" })).toBe(false);
  });
  it("requires all fields", () => expect(ok(photoUploadUrlRequestSchema, { fileName: "a" })).toBe(false));
});

describe("photoUploadUrlSuccessSchema", () => {
  const base = { uploadUrl: "https://a.test/x", storageKey: "k", publicUrl: "https://a.test/y", expiresInSeconds: 1, maxBytes: 1 };
  it("accepts valid input", () => expect(ok(photoUploadUrlSuccessSchema, base)).toBe(true));
  it("rejects bad urls, empty key, non-positive numbers", () => {
    expect(ok(photoUploadUrlSuccessSchema, { ...base, uploadUrl: "nope" })).toBe(false);
    expect(ok(photoUploadUrlSuccessSchema, { ...base, publicUrl: "nope" })).toBe(false);
    expect(ok(photoUploadUrlSuccessSchema, { ...base, storageKey: " " })).toBe(false);
    expect(ok(photoUploadUrlSuccessSchema, { ...base, expiresInSeconds: 0 })).toBe(false);
    expect(ok(photoUploadUrlSuccessSchema, { ...base, maxBytes: 0 })).toBe(false);
  });
});

describe("photoFinalizeRequestSchema", () => {
  it("storageKey 1..512", () => {
    expect(ok(photoFinalizeRequestSchema, { storageKey: "" })).toBe(false);
    expect(ok(photoFinalizeRequestSchema, { storageKey: "a".repeat(512) })).toBe(true);
    expect(ok(photoFinalizeRequestSchema, { storageKey: "a".repeat(513) })).toBe(false);
    expect(ok(photoFinalizeRequestSchema, {})).toBe(false);
  });
  it("caption optional, nullable, max 500", () => {
    const storageKey = "k";
    expect(ok(photoFinalizeRequestSchema, { storageKey })).toBe(true);
    expect(ok(photoFinalizeRequestSchema, { storageKey, caption: null })).toBe(true);
    expect(ok(photoFinalizeRequestSchema, { storageKey, caption: "a".repeat(500) })).toBe(true);
    expect(ok(photoFinalizeRequestSchema, { storageKey, caption: "a".repeat(501) })).toBe(false);
  });
});

describe("updatePhotoRequestSchema", () => {
  it("caption required, nullable, max 500", () => {
    expect(ok(updatePhotoRequestSchema, {})).toBe(false);
    expect(ok(updatePhotoRequestSchema, { caption: null })).toBe(true);
    expect(ok(updatePhotoRequestSchema, { caption: "" })).toBe(true);
    expect(ok(updatePhotoRequestSchema, { caption: "a".repeat(500) })).toBe(true);
    expect(ok(updatePhotoRequestSchema, { caption: "a".repeat(501) })).toBe(false);
  });
});

describe("photo success schemas", () => {
  it("passthrough extra photo fields but require id", () => {
    for (const s of [photoFinalizeSuccessSchema, updatePhotoSuccessSchema]) {
      const r = s.safeParse({ photo: { id: "1", url: "x" } });
      expect(r.success && r.data.photo).toEqual({ id: "1", url: "x" });
      expect(ok(s, { photo: { id: "" } })).toBe(false);
      expect(ok(s, {})).toBe(false);
    }
  });
});
