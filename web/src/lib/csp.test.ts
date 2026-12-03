import { describe, expect, it } from "vitest";
import { storageCspDirectives, storageOrigins } from "@/lib/csp";

describe("storage CSP sources", () => {
  it("uses the public base URL origin, dropping the path", () => {
    const d = storageCspDirectives({ UPLOAD_S3_PUBLIC_BASE_URL: "https://cdn.example.com/bucket/photos" });
    expect(d).toContain("img-src 'self' data: blob: https://cdn.example.com");
    expect(d).toContain("connect-src 'self' https://cdn.example.com");
    expect(d).toContain("default-src 'self'");
  });

  it("uses the endpoint alone and keeps its port", () => {
    const d = storageCspDirectives({ UPLOAD_S3_ENDPOINT: "http://localhost:9000" });
    expect(d).toContain("img-src 'self' data: blob: http://localhost:9000");
    expect(d).toContain("connect-src 'self' http://localhost:9000");
  });

  it("lists both origins, deduplicated", () => {
    expect(
      storageOrigins({ UPLOAD_S3_PUBLIC_BASE_URL: "https://s3.example.com/a", UPLOAD_S3_ENDPOINT: "https://s3.example.com" }),
    ).toEqual(["https://s3.example.com"]);
    expect(
      storageOrigins({ UPLOAD_S3_PUBLIC_BASE_URL: "https://cdn.example.com", UPLOAD_S3_ENDPOINT: "https://s3.example.com" }),
    ).toEqual(["https://cdn.example.com", "https://s3.example.com"]);
  });

  it("returns no directives when both are unset (current behaviour)", () => {
    expect(storageCspDirectives({})).toEqual([]);
  });

  it("ignores invalid and non-http URLs", () => {
    expect(storageCspDirectives({ UPLOAD_S3_PUBLIC_BASE_URL: "not a url", UPLOAD_S3_ENDPOINT: "javascript:alert(1)" })).toEqual([]);
    expect(storageOrigins({ UPLOAD_S3_PUBLIC_BASE_URL: "nope", UPLOAD_S3_ENDPOINT: "https://s3.example.com" })).toEqual([
      "https://s3.example.com",
    ]);
  });
});
