import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ getAuthSession: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  prisma: { user: { findUnique: vi.fn(), update: vi.fn() } },
}));
vi.mock("@/lib/upload-config", () => ({
  uploadRules: { maxBytes: 10 * 1024 * 1024, allowedImageTypes: ["image/jpeg", "image/png", "image/webp"] },
  getUploadStorageConfig: vi.fn(),
  buildObjectUrl: vi.fn(),
}));
vi.mock("@/lib/read-url", () => ({ resolveReadUrl: vi.fn(async (_key: string, url: string) => url) }));

const s3Send = vi.fn();
vi.mock("@/lib/storage", async () => {
  const actual = await vi.importActual<typeof import("@/lib/storage")>("@/lib/storage");
  return { ...actual, createS3Client: () => ({ send: s3Send }) };
});

import { getAuthSession } from "@/auth";
import { prisma } from "@/lib/prisma";
import { AVATAR_MAX_BYTES } from "@/lib/storage";
import { buildObjectUrl, getUploadStorageConfig } from "@/lib/upload-config";
import { POST } from "./route";

const UUID = "123e4567-e89b-12d3-a456-426614174000";
const KEY = `avatars/u1/1700000000000-${UUID}.png`;
const URL_FOR_KEY = `http://localhost:9000/cars-of-ceylon/${KEY}`;

function req(body: unknown) {
  return new Request("http://localhost/api/account/avatar/finalize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function setup(previousAvatarKey: string | null = null) {
  vi.mocked(getAuthSession).mockResolvedValue({ user: { id: "u1" } } as never);
  vi.mocked(prisma.user.findUnique).mockImplementation((async (args: { select: Record<string, boolean> }) =>
    args.select.avatarKey ? { avatarKey: previousAvatarKey } : { bannedAt: null, sessionsValidAfter: null }) as never);
  vi.mocked(getUploadStorageConfig).mockReturnValue({ bucket: "cars-of-ceylon" } as never);
  vi.mocked(buildObjectUrl).mockReturnValue(URL_FOR_KEY);
}

function sentKeys() {
  return s3Send.mock.calls.map(([command]) => ({ name: command.constructor.name, key: command.input.Key }));
}

describe("POST /api/account/avatar/finalize", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getAuthSession).mockResolvedValue(null as never);
  });

  it("returns 401 when not signed in", async () => {
    const response = await POST(req({ storageKey: KEY }));
    expect(response.status).toBe(401);
    expect(s3Send).not.toHaveBeenCalled();
  });

  it("returns 400 for an invalid payload", async () => {
    setup();
    const response = await POST(req({ storageKey: "" }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("Invalid avatar data");
  });

  it("returns 503 when storage is not configured", async () => {
    setup();
    vi.mocked(getUploadStorageConfig).mockReturnValue(null);
    const response = await POST(req({ storageKey: KEY }));
    expect(response.status).toBe(503);
  });

  it.each([
    ["another user", `avatars/u2/1700000000000-${UUID}.png`],
    ["a vehicle photo key", `vehicles/v1/u1/1700000000000-${UUID}.png`],
    ["path traversal", `avatars/u1/../u2/1700000000000-${UUID}.png`],
    ["unexpected extension", `avatars/u1/1700000000000-${UUID}.html`],
  ])("rejects a storage key from %s with 400 before touching storage", async (_label, key) => {
    setup();
    const response = await POST(req({ storageKey: key }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("Invalid storage key");
    expect(s3Send).not.toHaveBeenCalled();
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("returns 400 when the object was never uploaded", async () => {
    setup();
    s3Send.mockRejectedValue(new Error("NotFound"));
    const response = await POST(req({ storageKey: KEY }));
    expect(response.status).toBe(400);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it.each([
    ["too large", { ContentLength: AVATAR_MAX_BYTES + 1, ContentType: "image/png" }],
    ["empty", { ContentLength: 0, ContentType: "image/png" }],
    ["missing length", { ContentType: "image/png" }],
    ["wrong type", { ContentLength: 1024, ContentType: "image/gif" }],
    ["missing type", { ContentLength: 1024 }],
  ])("deletes the object and returns 400 when it is %s", async (_label, head) => {
    setup();
    s3Send.mockResolvedValueOnce(head).mockResolvedValueOnce({});
    const response = await POST(req({ storageKey: KEY }));
    expect(response.status).toBe(400);
    expect(sentKeys()).toEqual([
      { name: "HeadObjectCommand", key: KEY },
      { name: "DeleteObjectCommand", key: KEY },
    ]);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("accepts an object at exactly the size limit and stores it on the user", async () => {
    setup();
    s3Send.mockResolvedValue({ ContentLength: AVATAR_MAX_BYTES, ContentType: "image/png" });
    vi.mocked(prisma.user.update).mockResolvedValue({} as never);

    const response = await POST(req({ storageKey: KEY }));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ image: URL_FOR_KEY });
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: "u1" }, data: { image: URL_FOR_KEY, avatarKey: KEY } });
    expect(sentKeys()).toEqual([{ name: "HeadObjectCommand", key: KEY }]);
  });

  it("deletes the previously uploaded avatar after replacing it", async () => {
    const oldKey = `avatars/u1/1600000000000-${UUID}.jpg`;
    setup(oldKey);
    s3Send.mockResolvedValue({ ContentLength: 1024, ContentType: "image/png" });
    vi.mocked(prisma.user.update).mockResolvedValue({} as never);

    const response = await POST(req({ storageKey: KEY }));

    expect(response.status).toBe(200);
    expect(sentKeys()).toEqual([
      { name: "HeadObjectCommand", key: KEY },
      { name: "DeleteObjectCommand", key: oldKey },
    ]);
  });

  it("does not delete anything when the previous avatar is the same key", async () => {
    setup(KEY);
    s3Send.mockResolvedValue({ ContentLength: 1024, ContentType: "image/png" });
    vi.mocked(prisma.user.update).mockResolvedValue({} as never);

    const response = await POST(req({ storageKey: KEY }));

    expect(response.status).toBe(200);
    expect(sentKeys()).toEqual([{ name: "HeadObjectCommand", key: KEY }]);
  });
});
