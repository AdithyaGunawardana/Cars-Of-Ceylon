import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { buildContentSecurityPolicy, proxy } from "@/proxy";

function req(method: string, headers: Record<string, string> = {}) {
  return new NextRequest("http://localhost:3000/api/vehicles", { method, headers: { host: "localhost:3000", ...headers } });
}

function pageReq(path = "/vehicles") {
  return new NextRequest(`http://localhost:3000${path}`, { headers: { host: "localhost:3000" } });
}

function nonceOf(policy: string | null) {
  return policy?.match(/'nonce-([^']+)'/)?.[1];
}

describe("proxy page CSP", () => {
  it("sets a strict nonce-based script-src on page responses", () => {
    const policy = proxy(pageReq()).headers.get("content-security-policy");
    expect(policy).toMatch(/^script-src 'self' 'nonce-[A-Za-z0-9+/=]+' 'strict-dynamic'(?: 'unsafe-eval')?;/);
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("base-uri 'self'");
    expect(policy).toContain("form-action 'self'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).not.toContain("script-src 'self' 'unsafe-inline'");
  });

  it("nonces style elements, allows style attributes and keeps fonts same-origin", () => {
    const policy = proxy(pageReq()).headers.get("content-security-policy") ?? "";
    const nonce = nonceOf(policy);
    expect(policy).toContain(`style-src-elem 'self' 'nonce-${nonce}'`);
    expect(policy).toContain("style-src-attr 'unsafe-inline'");
    expect(policy).toContain("font-src 'self'");
    expect(policy).not.toMatch(/font-src[^;]*data:/);
  });

  it("generates a fresh nonce for every request", () => {
    const nonces = new Set(
      Array.from({ length: 5 }, () => nonceOf(proxy(pageReq("/")).headers.get("content-security-policy"))),
    );
    expect(nonces.size).toBe(5);
    expect(nonces.has(undefined)).toBe(false);
  });

  it("forwards the nonce and policy to rendering through request headers", () => {
    const response = proxy(pageReq());
    const policy = response.headers.get("content-security-policy");
    expect(response.headers.get("x-middleware-request-x-nonce")).toBe(nonceOf(policy));
    expect(response.headers.get("x-middleware-request-content-security-policy")).toBe(policy);
  });

  it("allows eval only in development", () => {
    expect(buildContentSecurityPolicy("abc", true)).toContain("'unsafe-eval'");
    expect(buildContentSecurityPolicy("abc", false)).not.toContain("unsafe-eval");
  });

  it("limits img-src and connect-src to storage origins when configured", () => {
    const policy = buildContentSecurityPolicy("abc", false, { UPLOAD_S3_ENDPOINT: "https://s3.example.com/x" });
    expect(policy).toContain("img-src 'self' data: blob: https://s3.example.com");
    expect(policy).toContain("connect-src 'self' https://s3.example.com");
    expect(buildContentSecurityPolicy("abc", false, {})).not.toContain("img-src");
  });

  it("does not add the page CSP to API responses", () => {
    expect(proxy(req("GET")).headers.get("content-security-policy")).toBeNull();
  });
});

describe("proxy origin check", () => {
  it("passes safe methods through regardless of origin", () => {
    expect(proxy(req("GET", { origin: "https://evil.example" })).status).toBe(200);
  });

  it("passes requests without Origin (native mobile, curl)", () => {
    expect(proxy(req("POST")).status).toBe(200);
  });

  it("passes same-origin mutations", () => {
    expect(proxy(req("POST", { origin: "http://localhost:3000" })).status).toBe(200);
  });

  it("blocks cross-origin mutations with 403", async () => {
    const response = proxy(req("DELETE", { origin: "https://evil.example" }));
    expect(response.status).toBe(403);
    expect((await response.json()).error).toBe("Cross-origin request blocked");
  });

  it("blocks malformed Origin values", () => {
    expect(proxy(req("PATCH", { origin: "null" })).status).toBe(403);
  });
});
