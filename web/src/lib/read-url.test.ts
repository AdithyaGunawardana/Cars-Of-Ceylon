import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { getReadUrlConfig, isReadUrlForKey, resolveNullableReadUrl, resolveReadUrl, withReadUrls } from "./read-url";

const S3_ENV = {
  UPLOAD_S3_ENDPOINT: "https://storage.example.com",
  UPLOAD_S3_REGION: "us-east-1",
  UPLOAD_S3_BUCKET: "bucket",
  UPLOAD_S3_ACCESS_KEY_ID: "key",
  UPLOAD_S3_SECRET_ACCESS_KEY: "secret",
  UPLOAD_S3_PUBLIC_BASE_URL: "https://cdn.example.com/bucket",
};
const KEY = "vehicles/v1/u1/1-aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.jpg";
const STORED = `https://cdn.example.com/bucket/${KEY}`;
const NOW = new Date("2026-12-03T10:15:00.000Z");

const saved: Record<string, string | undefined> = {};
function setEnv(values: Record<string, string | undefined>) {
  for (const [name, value] of Object.entries(values)) {
    if (!(name in saved)) saved[name] = process.env[name];
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
}

beforeEach(() => setEnv({ ...S3_ENV, UPLOAD_S3_READ_MODE: undefined, UPLOAD_S3_READ_URL_TTL_SECONDS: undefined }));
afterEach(() => {
  for (const [name, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

describe("getReadUrlConfig", () => {
  it("defaults to public mode and a one hour TTL", () => {
    expect(getReadUrlConfig({})).toEqual({ mode: "public", ttlSeconds: 3600 });
  });
  it("treats unknown values as public and clamps the TTL", () => {
    expect(getReadUrlConfig({ UPLOAD_S3_READ_MODE: "bogus" }).mode).toBe("public");
    expect(getReadUrlConfig({ UPLOAD_S3_READ_MODE: " Signed " }).mode).toBe("signed");
    expect(getReadUrlConfig({ UPLOAD_S3_READ_URL_TTL_SECONDS: "5" }).ttlSeconds).toBe(60);
    expect(getReadUrlConfig({ UPLOAD_S3_READ_URL_TTL_SECONDS: "99999999" }).ttlSeconds).toBe(604800);
    expect(getReadUrlConfig({ UPLOAD_S3_READ_URL_TTL_SECONDS: "abc" }).ttlSeconds).toBe(3600);
  });
});

describe("resolveReadUrl public mode", () => {
  it("returns the stored URL unchanged", async () => {
    expect(await resolveReadUrl(KEY, STORED)).toBe(STORED);
    expect(await resolveReadUrl(null, "https://example.com/a.png")).toBe("https://example.com/a.png");
  });
  it("stays unchanged even when an explicit public mode is set", async () => {
    setEnv({ UPLOAD_S3_READ_MODE: "public" });
    expect(await resolveReadUrl(KEY, STORED)).toBe(STORED);
  });
});

describe("resolveReadUrl signed mode", () => {
  beforeEach(() => setEnv({ UPLOAD_S3_READ_MODE: "signed" }));

  it("returns a presigned GET URL for the object, not the public base URL", async () => {
    const url = new URL(await resolveReadUrl(KEY, STORED, { now: NOW }));
    expect(url.origin).toBe("https://storage.example.com");
    expect(url.pathname).toBe(`/bucket/${KEY}`);
    expect(url.searchParams.get("X-Amz-Algorithm")).toBe("AWS4-HMAC-SHA256");
    expect(url.searchParams.get("X-Amz-Signature")).toBeTruthy();
    expect(url.toString()).not.toContain("cdn.example.com");
  });

  it("uses the configured expiry and snaps the signing time to half-TTL windows", async () => {
    setEnv({ UPLOAD_S3_READ_URL_TTL_SECONDS: "600" });
    const url = new URL(await resolveReadUrl(KEY, STORED, { now: new Date("2026-12-03T10:17:10.000Z") }));
    expect(url.searchParams.get("X-Amz-Expires")).toBe("600");
    // 300 s windows: 10:17:10 snaps to 10:15:00, so the URL stays valid for at least 300 s.
    expect(url.searchParams.get("X-Amz-Date")).toBe("20261203T101500Z");
  });

  it("returns the same URL inside a window and a new one in the next window", async () => {
    setEnv({ UPLOAD_S3_READ_URL_TTL_SECONDS: "600" });
    const a = await resolveReadUrl(KEY, STORED, { now: new Date("2026-12-03T10:15:01.000Z") });
    const b = await resolveReadUrl(KEY, STORED, { now: new Date("2026-12-03T10:19:59.000Z") });
    const c = await resolveReadUrl(KEY, STORED, { now: new Date("2026-12-03T10:20:00.000Z") });
    expect(b).toBe(a);
    expect(c).not.toBe(a);
  });

  it("passes through values that are not our uploads (no storage key)", async () => {
    expect(await resolveReadUrl(null, "https://example.com/a.png")).toBe("https://example.com/a.png");
    expect(await resolveNullableReadUrl(null, null)).toBeNull();
  });

  it("falls back to the stored URL when storage is not configured", async () => {
    setEnv({ UPLOAD_S3_ENDPOINT: undefined });
    expect(await resolveReadUrl(KEY, STORED)).toBe(STORED);
  });

  it("signs every photo row and keeps other fields", async () => {
    const [photo] = await withReadUrls([{ id: "p1", storageKey: KEY, url: STORED }]);
    expect(photo.id).toBe("p1");
    expect(photo.url).toContain("X-Amz-Signature=");
  });

  it("isReadUrlForKey recognises public and presigned URLs of the same key, nothing else", async () => {
    setEnv({ UPLOAD_S3_READ_MODE: "signed" });
    const signed = await resolveReadUrl(KEY, STORED, { now: NOW });
    expect(isReadUrlForKey(signed, KEY)).toBe(true);
    expect(isReadUrlForKey(STORED, KEY)).toBe(true);
    expect(isReadUrlForKey("https://example.com/other.png", KEY)).toBe(false);
    expect(isReadUrlForKey(signed, null)).toBe(false);
    expect(isReadUrlForKey("not a url", KEY)).toBe(false);
  });
});
