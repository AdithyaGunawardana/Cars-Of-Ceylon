import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ getAuthSession: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: vi.fn() } } }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: vi.fn() }));
vi.mock("@/lib/upload-config", () => ({
  uploadRules: { maxBytes: 10 * 1024 * 1024, allowedImageTypes: ["image/jpeg", "image/png", "image/webp"] },
  getUploadStorageConfig: vi.fn(),
  buildObjectUrl: vi.fn(),
}));
vi.mock("@aws-sdk/s3-request-presigner", () => ({ getSignedUrl: vi.fn() }));
vi.mock("@/lib/storage", async () => {
  const actual = await vi.importActual<typeof import("@/lib/storage")>("@/lib/storage");
  return { ...actual, createS3Client: () => ({}) };
});

import { getAuthSession } from "@/auth";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";
import { AVATAR_MAX_BYTES, isValidAvatarKey } from "@/lib/storage";
import { getUploadStorageConfig } from "@/lib/upload-config";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { POST } from "./route";

function req(body: unknown) {
  return new Request("http://localhost/api/account/avatar/upload-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function signedIn() {
  vi.mocked(getAuthSession).mockResolvedValue({ user: { id: "u1" } } as never);
  vi.mocked(prisma.user.findUnique).mockResolvedValue({ bannedAt: null, sessionsValidAfter: null } as never);
  vi.mocked(rateLimit).mockResolvedValue({ allowed: true, retryAfterSeconds: 0 } as never);
  vi.mocked(getUploadStorageConfig).mockReturnValue({
    endpoint: "http://localhost:9000",
    region: "us-east-1",
    bucket: "cars-of-ceylon",
    accessKeyId: "k",
    secretAccessKey: "s",
  } as never);
  vi.mocked(getSignedUrl).mockResolvedValue("http://signed.example/put");
}

describe("POST /api/account/avatar/upload-url", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns 401 when not signed in", async () => {
    vi.mocked(getAuthSession).mockResolvedValue(null as never);
    const response = await POST(req({ fileType: "image/png", fileSize: 100 }));
    expect(response.status).toBe(401);
    expect(getSignedUrl).not.toHaveBeenCalled();
  });

  it("returns 429 with Retry-After when rate limited", async () => {
    signedIn();
    vi.mocked(rateLimit).mockResolvedValue({ allowed: false, retryAfterSeconds: 42 } as never);
    const response = await POST(req({ fileType: "image/png", fileSize: 100 }));
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("42");
    expect(rateLimit).toHaveBeenCalledWith("avatar-upload:u1", 20, 60 * 60 * 1000);
  });

  it.each([
    ["missing fields", {}],
    ["zero size", { fileType: "image/png", fileSize: 0 }],
    ["non-integer size", { fileType: "image/png", fileSize: 1.5 }],
  ])("returns 400 for invalid payload (%s)", async (_label, body) => {
    signedIn();
    const response = await POST(req(body));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("Invalid upload request");
  });

  it("returns 400 for an unsupported file type", async () => {
    signedIn();
    const response = await POST(req({ fileType: "image/gif", fileSize: 100 }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("Unsupported file type");
    expect(getSignedUrl).not.toHaveBeenCalled();
  });

  it("returns 400 when the file exceeds the avatar size limit", async () => {
    signedIn();
    const response = await POST(req({ fileType: "image/png", fileSize: AVATAR_MAX_BYTES + 1 }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain("File too large");
    expect(getSignedUrl).not.toHaveBeenCalled();
  });

  it("returns 503 when upload storage is not configured", async () => {
    signedIn();
    vi.mocked(getUploadStorageConfig).mockReturnValue(null);
    const response = await POST(req({ fileType: "image/png", fileSize: 100 }));
    expect(response.status).toBe(503);
  });

  it("mints a signed URL and a storage key bound to the caller", async () => {
    signedIn();
    const response = await POST(req({ fileType: "image/png", fileSize: AVATAR_MAX_BYTES }));
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload.uploadUrl).toBe("http://signed.example/put");
    expect(payload.maxBytes).toBe(AVATAR_MAX_BYTES);
    expect(payload.expiresInSeconds).toBe(300);
    expect(payload.storageKey).toMatch(/^avatars\/u1\/\d+-[0-9a-f-]{36}\.png$/);
    expect(isValidAvatarKey(payload.storageKey, "u1")).toBe(true);
    expect(isValidAvatarKey(payload.storageKey, "u2")).toBe(false);
  });
});
