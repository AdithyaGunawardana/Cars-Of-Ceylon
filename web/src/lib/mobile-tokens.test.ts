import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    mobileRefreshToken: { create: vi.fn() },
  },
}));

import { prisma } from "@/lib/prisma";
import { issueSession } from "./mobile-tokens";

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

describe("mobile token response user.image", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("AUTH_SECRET", "test-secret-test-secret-test-secret-1234");
    vi.stubEnv("NEXTAUTH_SECRET", "test-secret-test-secret-test-secret-1234");
    for (const [name, value] of Object.entries(S3_ENV)) vi.stubEnv(name, value);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: "u1",
      name: "Ann",
      email: "ann@example.com",
      image: STORED,
      avatarKey: KEY,
      role: "USER",
      bannedAt: null,
    } as never);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("public mode: returns the stored image URL unchanged", async () => {
    vi.stubEnv("UPLOAD_S3_READ_MODE", "");
    const pair = await issueSession("u1");
    expect(pair?.user.image).toBe(STORED);
  });

  it("signed mode: returns a presigned URL for the uploaded avatar", async () => {
    vi.stubEnv("UPLOAD_S3_READ_MODE", "signed");
    const pair = await issueSession("u1");
    expect(pair?.user.image).toContain("X-Amz-Signature=");
    expect(new URL(pair!.user.image!).pathname).toBe(`/bucket/${KEY}`);
  });
});
