import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { S3Client } from "@aws-sdk/client-s3";

// Real S3 client (presigning needs it); only the network send is stubbed.
const send = vi.spyOn(S3Client.prototype, "send").mockResolvedValue({} as never);

vi.mock("@/lib/api-auth", () => ({
  requireSession: vi.fn().mockResolvedValue({ ok: true, userId: "u1" }),
  errorResponse: (message: string, status: number) => Response.json({ error: message }, { status }),
}));

const prismaTx = vi.hoisted(() => ({ user: { update: vi.fn() }, follow: { updateMany: vi.fn() } }));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn(), update: vi.fn() },
    follow: { updateMany: vi.fn() },
    $transaction: vi.fn(async (fn: (tx: unknown) => unknown) => fn(prismaTx)),
  },
}));

import { prisma } from "@/lib/prisma";
import { GET, PATCH } from "./route";

const KEY = "avatars/u1/1-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.jpg";
const STORED = `https://cdn.example.com/bucket/${KEY}`;
const S3_ENV: Record<string, string> = {
  UPLOAD_S3_ENDPOINT: "https://storage.example.com",
  UPLOAD_S3_REGION: "us-east-1",
  UPLOAD_S3_BUCKET: "bucket",
  UPLOAD_S3_ACCESS_KEY_ID: "key",
  UPLOAD_S3_SECRET_ACCESS_KEY: "secret",
  UPLOAD_S3_PUBLIC_BASE_URL: "https://cdn.example.com/bucket",
};

const row = (overrides: Record<string, unknown> = {}) => ({
  id: "u1",
  name: "Ann",
  email: "ann@example.com",
  image: STORED,
  avatarKey: KEY,
  profile: null,
  emailVerified: null,
  profileVisibility: "PUBLIC",
  ...overrides,
});

function patch(body: unknown) {
  return PATCH(new Request("http://localhost/api/account", { method: "PATCH", body: JSON.stringify(body) }));
}

// Same-window signed URL a client would have been shown (and may echo back from the settings form).
async function signedUrlFromGet() {
  vi.mocked(prisma.user.findUnique).mockResolvedValue(row() as never);
  const payload = await (await GET()).json();
  return payload.user.image as string;
}

describe("account avatar reads (/api/account)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const [name, value] of Object.entries(S3_ENV)) vi.stubEnv(name, value);
    vi.stubEnv("UPLOAD_S3_READ_MODE", "");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("public mode: GET returns the stored image URL unchanged", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(row() as never);
    const payload = await (await GET()).json();
    expect(payload.user.image).toBe(STORED);
  });

  it("signed mode: GET returns a presigned URL for an uploaded avatar", async () => {
    vi.stubEnv("UPLOAD_S3_READ_MODE", "signed");
    const image = await signedUrlFromGet();
    expect(image).toContain("X-Amz-Signature=");
    expect(new URL(image).pathname).toBe(`/bucket/${KEY}`);
  });

  it("signed mode: an externally hosted avatar (no key) is returned as is", async () => {
    vi.stubEnv("UPLOAD_S3_READ_MODE", "signed");
    vi.mocked(prisma.user.findUnique).mockResolvedValue(row({ image: "https://example.com/a.png", avatarKey: null }) as never);
    const payload = await (await GET()).json();
    expect(payload.user.image).toBe("https://example.com/a.png");
  });

  it("signed mode: PATCH echoing the signed URL does not store it or retire the avatar", async () => {
    vi.stubEnv("UPLOAD_S3_READ_MODE", "signed");
    const signed = await signedUrlFromGet();
    vi.mocked(prisma.user.findUnique).mockResolvedValue(row() as never);
    vi.mocked(prisma.user.update).mockResolvedValue(row({ name: "Bea" }) as never);

    const response = await patch({ name: "Bea", image: signed });

    expect(response.status).toBe(200);
    const data = vi.mocked(prisma.user.update).mock.calls[0]![0].data as Record<string, unknown>;
    expect(data).toEqual({ name: "Bea" });
    expect(data).not.toHaveProperty("image");
    expect(data).not.toHaveProperty("avatarKey");
    expect(send).not.toHaveBeenCalled();
    expect((await response.json()).user.image).toContain("X-Amz-Signature=");
  });

  it("public mode: PATCH with the unchanged stored URL keeps the avatar", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(row() as never);
    vi.mocked(prisma.user.update).mockResolvedValue(row() as never);
    await patch({ image: STORED });
    const data = vi.mocked(prisma.user.update).mock.calls[0]![0].data as Record<string, unknown>;
    expect(data).not.toHaveProperty("avatarKey");
    expect(send).not.toHaveBeenCalled();
  });

  it("a different link or removal still retires the uploaded avatar (both modes)", async () => {
    vi.stubEnv("UPLOAD_S3_READ_MODE", "signed");
    vi.mocked(prisma.user.findUnique).mockResolvedValue(row() as never);
    vi.mocked(prisma.user.update).mockResolvedValue(row({ image: "https://example.com/b.png", avatarKey: null }) as never);

    await patch({ image: "https://example.com/b.png" });
    const data = vi.mocked(prisma.user.update).mock.calls[0]![0].data as Record<string, unknown>;
    expect(data).toMatchObject({ image: "https://example.com/b.png", avatarKey: null });
    expect(send).toHaveBeenCalledTimes(1);

    vi.mocked(prisma.user.update).mockClear();
    await patch({ image: "" });
    expect(vi.mocked(prisma.user.update).mock.calls[0]![0].data).toMatchObject({ image: null, avatarKey: null });
  });
});

describe("account profileVisibility (/api/account)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("GET exposes profileVisibility", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(row({ profileVisibility: "PRIVATE" }) as never);
    expect((await (await GET()).json()).user.profileVisibility).toBe("PRIVATE");
  });

  it("rejects an invalid value", async () => {
    const res = await patch({ profileVisibility: "FRIENDS" });
    expect(res.status).toBe(400);
  });

  it("PUBLIC -> PRIVATE is a plain update and leaves followers alone", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(row({ avatarKey: null, profileVisibility: "PUBLIC" }) as never);
    vi.mocked(prisma.user.update).mockResolvedValue(row({ avatarKey: null, profileVisibility: "PRIVATE" }) as never);
    const res = await patch({ profileVisibility: "PRIVATE" });
    expect(res.status).toBe(200);
    expect((await res.json()).user.profileVisibility).toBe("PRIVATE");
    expect(vi.mocked(prisma.user.update).mock.calls[0][0].data).toEqual({ profileVisibility: "PRIVATE" });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prismaTx.follow.updateMany).not.toHaveBeenCalled();
  });

  it("PRIVATE -> PUBLIC accepts all pending requests in the same transaction", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(row({ avatarKey: null, profileVisibility: "PRIVATE" }) as never);
    prismaTx.user.update.mockResolvedValue(row({ avatarKey: null, profileVisibility: "PUBLIC" }));
    const res = await patch({ profileVisibility: "PUBLIC" });
    expect(res.status).toBe(200);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prismaTx.follow.updateMany).toHaveBeenCalledWith({
      where: { followeeId: "u1", status: "PENDING" },
      data: { status: "ACCEPTED" },
    });
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it("PUBLIC -> PUBLIC does not touch follows", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(row({ avatarKey: null, profileVisibility: "PUBLIC" }) as never);
    vi.mocked(prisma.user.update).mockResolvedValue(row({ avatarKey: null }) as never);
    await patch({ profileVisibility: "PUBLIC" });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
