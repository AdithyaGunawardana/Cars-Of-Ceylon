import { afterEach, describe, expect, it, vi } from "vitest";
import { buildObjectUrl, getUploadStorageConfig, uploadRules } from "./upload-config";

const keys = ["ENDPOINT", "REGION", "BUCKET", "ACCESS_KEY_ID", "SECRET_ACCESS_KEY", "PUBLIC_BASE_URL"];
function setEnv(values: Record<string, string>) {
  for (const key of keys) vi.stubEnv(`UPLOAD_S3_${key}`, values[key] ?? "");
}

afterEach(() => vi.unstubAllEnvs());

describe("upload config", () => {
  it("limits uploads to 10 MB images", () => {
    expect(uploadRules.maxBytes).toBe(10 * 1024 * 1024);
    expect(uploadRules.allowedImageTypes).toEqual(["image/jpeg", "image/png", "image/webp"]);
  });

  it("returns null when a required variable is missing", () => {
    setEnv({ ENDPOINT: "http://s3", REGION: "r", BUCKET: "b", ACCESS_KEY_ID: "k" });
    expect(getUploadStorageConfig()).toBeNull();
  });

  it("reads a complete config", () => {
    setEnv({ ENDPOINT: "http://s3", REGION: "r", BUCKET: "b", ACCESS_KEY_ID: "k", SECRET_ACCESS_KEY: "s" });
    expect(getUploadStorageConfig()).toMatchObject({ endpoint: "http://s3", bucket: "b" });
  });

  it("builds object URLs from the public base URL or the endpoint path", () => {
    const base = { endpoint: "http://s3/", region: "r", bucket: "b", accessKeyId: "k", secretAccessKey: "s" };
    expect(buildObjectUrl("a/b.png", { ...base, publicBaseUrl: "https://cdn.example/" })).toBe("https://cdn.example/a/b.png");
    expect(buildObjectUrl("a/b.png", { ...base, publicBaseUrl: undefined })).toBe("http://s3/b/a/b.png");
  });

  it("throws when storage is not configured", () => {
    expect(() => buildObjectUrl("x", null)).toThrow("not configured");
  });
});
