import { describe, expect, it } from "vitest";
import { photoWireSchema } from "@/lib/contracts/response-schemas";

const photo = {
  id: "p1",
  vehicleId: "v1",
  userId: "u1",
  uploader: { id: "u1", name: "Ann" },
  storageKey: "vehicles/v1/u1/k.png",
  url: "http://localhost:9000/k.png",
  caption: null,
  hiddenAt: null,
  createdAt: "2026-01-01T00:00:00.000Z",
};

describe("photoWireSchema", () => {
  it("accepts an uploader with a name or a null name", () => {
    expect(photoWireSchema.safeParse(photo).success).toBe(true);
    expect(photoWireSchema.safeParse({ ...photo, uploader: { id: "u1", name: null } }).success).toBe(true);
  });

  it("requires the uploader and keeps userId", () => {
    expect(photoWireSchema.safeParse({ ...photo, uploader: undefined }).success).toBe(false);
    expect(photoWireSchema.safeParse({ ...photo, userId: undefined }).success).toBe(false);
  });

  it("rejects personal data on the uploader", () => {
    expect(photoWireSchema.safeParse({ ...photo, uploader: { id: "u1", name: "Ann", email: "a@b.c" } }).success).toBe(false);
  });
});
