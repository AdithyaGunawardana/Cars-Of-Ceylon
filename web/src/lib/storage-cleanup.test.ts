/* eslint-disable @typescript-eslint/no-explicit-any -- loose fakes for S3 command inputs */
import { beforeEach, describe, expect, it, vi } from "vitest";

const p = vi.hoisted(() => ({
  vehiclePhoto: { findMany: vi.fn() },
  user: { findMany: vi.fn() },
  vehicle: { findMany: vi.fn(), deleteMany: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ prisma: p }));

import { findOrphanedObjects, purgeDeletedVehicles, runStorageCleanup } from "@/lib/storage-cleanup";

import type { S3Client } from "@aws-sdk/client-s3";
const NOW = new Date("2025-06-10T00:00:00Z");
const old = new Date("2025-06-01T00:00:00Z");
const fresh = new Date("2025-06-09T23:00:00Z");

function fakeS3(listing: Record<string, { Key: string; LastModified: Date }[]>, errors = 0) {
  const sent: { name: string; input: Record<string, any> }[] = [];
  const s3 = {
    send: vi.fn(async (cmd: { constructor: { name: string }; input: Record<string, any> }) => {
      const name = cmd.constructor.name;
      sent.push({ name, input: cmd.input });
      if (name === "ListObjectsV2Command") return { Contents: listing[cmd.input.Prefix] ?? [], IsTruncated: false };
      return { Errors: Array.from({ length: errors }) };
    }),
  };
  return { s3: s3 as unknown as S3Client, sent };
}

beforeEach(() => {
  vi.resetAllMocks();
  p.vehiclePhoto.findMany.mockResolvedValue([]);
  p.user.findMany.mockResolvedValue([]);
  p.vehicle.findMany.mockResolvedValue([]);
});

describe("findOrphanedObjects", () => {
  it("skips fresh uploads and referenced keys, reports old unreferenced ones per prefix", async () => {
    const { s3 } = fakeS3({
      "vehicles/": [
        { Key: "vehicles/kept", LastModified: old },
        { Key: "vehicles/orphan", LastModified: old },
        { Key: "vehicles/fresh", LastModified: fresh },
      ],
      "avatars/": [
        { Key: "avatars/me", LastModified: old },
        { Key: "avatars/gone", LastModified: old },
      ],
    });
    p.vehiclePhoto.findMany.mockResolvedValue([{ storageKey: "vehicles/kept" }]);
    p.user.findMany.mockResolvedValue([{ avatarKey: "avatars/me" }]);
    const orphans = await findOrphanedObjects({ s3, bucket: "b", now: NOW });
    expect(orphans).toEqual(["vehicles/orphan", "avatars/gone"]);
    expect(p.vehiclePhoto.findMany.mock.calls[0][0].where.storageKey.in).toEqual(["vehicles/kept", "vehicles/orphan"]);
  });
});

describe("purgeDeletedVehicles", () => {
  const rows = [{ id: "v1", photos: [{ storageKey: "k1" }, { storageKey: "k2" }] }];

  it("selects vehicles soft-deleted before the retention cutoff", async () => {
    const { s3 } = fakeS3({});
    await purgeDeletedVehicles({ s3, bucket: "b", now: NOW, purgeDeletedAfterDays: 30 });
    const lt = p.vehicle.findMany.mock.calls[0][0].where.deletedAt.lt as Date;
    expect(lt.toISOString()).toBe("2025-05-11T00:00:00.000Z");
  });

  it("dry-run reports but deletes nothing", async () => {
    p.vehicle.findMany.mockResolvedValue(rows);
    const { s3, sent } = fakeS3({});
    const r = await purgeDeletedVehicles({ s3, bucket: "b", now: NOW });
    expect(r).toEqual({ vehicleIds: ["v1"], keys: ["k1", "k2"], deletedObjects: 0 });
    expect(sent).toHaveLength(0);
    expect(p.vehicle.deleteMany).not.toHaveBeenCalled();
  });

  it("apply deletes objects then rows", async () => {
    p.vehicle.findMany.mockResolvedValue(rows);
    const { s3, sent } = fakeS3({});
    const r = await purgeDeletedVehicles({ s3, bucket: "b", now: NOW, apply: true });
    expect(r.deletedObjects).toBe(2);
    expect(sent[0].input.Delete.Objects).toEqual([{ Key: "k1" }, { Key: "k2" }]);
    expect(p.vehicle.deleteMany).toHaveBeenCalledWith({ where: { id: { in: ["v1"] } } });
  });

  it("keeps rows and throws when some objects fail to delete", async () => {
    p.vehicle.findMany.mockResolvedValue(rows);
    const { s3 } = fakeS3({}, 1);
    await expect(purgeDeletedVehicles({ s3, bucket: "b", now: NOW, apply: true })).rejects.toThrow(/retried/);
    expect(p.vehicle.deleteMany).not.toHaveBeenCalled();
  });
});

describe("runStorageCleanup", () => {
  it("dry-run (default) lists orphans without sending delete commands", async () => {
    const { s3, sent } = fakeS3({ "vehicles/": [{ Key: "vehicles/o", LastModified: old }] });
    const r = await runStorageCleanup({ s3, bucket: "b", now: NOW });
    expect(r).toEqual({ apply: false, orphanedObjects: ["vehicles/o"], purgedVehicleIds: [], deletedObjectCount: 0 });
    expect(sent.some((s) => s.name === "DeleteObjectsCommand")).toBe(false);
  });

  it("apply deletes orphans and counts them", async () => {
    const { s3, sent } = fakeS3({ "vehicles/": [{ Key: "vehicles/o", LastModified: old }] });
    const r = await runStorageCleanup({ s3, bucket: "b", now: NOW, apply: true });
    expect(r.deletedObjectCount).toBe(1);
    expect(sent.filter((s) => s.name === "DeleteObjectsCommand")).toHaveLength(1);
  });
});
