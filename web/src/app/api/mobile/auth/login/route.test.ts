import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/credentials", () => ({ verifyCredentials: vi.fn() }));
vi.mock("@/lib/mobile-tokens", () => ({ issueSession: vi.fn() }));

import { verifyCredentials } from "@/lib/credentials";
import { issueSession } from "@/lib/mobile-tokens";
import { POST } from "./route";

const pair = {
  accessToken: "access.jwt.value",
  accessTokenExpiresAt: "2026-12-04T03:00:00.000Z",
  refreshToken: "refresh-token-value-0123456789",
  refreshTokenExpiresAt: "2027-01-04T03:00:00.000Z",
  user: { id: "user-1", name: "A", email: "a@example.com", image: null, role: "USER" as const },
};
const user = { id: "user-1", email: "a@example.com", name: "A", image: null };

function request(body: unknown, ip = "203.0.113.9") {
  return new Request("http://localhost/api/mobile/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("POST /api/mobile/auth/login", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the token pair with no-store on success", async () => {
    vi.mocked(verifyCredentials).mockResolvedValue({ status: "ok", user });
    vi.mocked(issueSession).mockResolvedValue(pair);

    const res = await POST(request({ email: "a@example.com", password: "pw", deviceName: "  Pixel  " }));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    const body = await res.json();
    expect(body).toEqual(pair);
    expect(Object.keys(body).sort()).toEqual(["accessToken", "accessTokenExpiresAt", "refreshToken", "refreshTokenExpiresAt", "user"]);
    expect(verifyCredentials).toHaveBeenCalledWith(expect.objectContaining({ email: "a@example.com", password: "pw" }), "203.0.113.9");
    expect(issueSession).toHaveBeenCalledWith("user-1", "Pixel");
  });

  it("answers 401 with one generic message for unknown email and wrong password (no enumeration)", async () => {
    vi.mocked(verifyCredentials).mockResolvedValue({ status: "invalid" });
    const a = await POST(request({ email: "nobody@example.com", password: "pw" }));
    const b = await POST(request({ email: "a@example.com", password: "wrong" }));
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(await a.json()).toEqual({ error: "Invalid email or password" });
    expect(await b.json()).toEqual({ error: "Invalid email or password" });
    expect(issueSession).not.toHaveBeenCalled();
  });

  it("answers the same 401 for a banned user (credentials layer reports invalid)", async () => {
    vi.mocked(verifyCredentials).mockResolvedValue({ status: "invalid" });
    const res = await POST(request({ email: "banned@example.com", password: "pw" }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Invalid email or password" });
  });

  it("answers the same 401 when the session cannot be issued (user banned or removed meanwhile)", async () => {
    vi.mocked(verifyCredentials).mockResolvedValue({ status: "ok", user });
    vi.mocked(issueSession).mockResolvedValue(null);
    const res = await POST(request({ email: "a@example.com", password: "pw" }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Invalid email or password" });
  });

  it("answers 429 with Retry-After when throttled", async () => {
    vi.mocked(verifyCredentials).mockResolvedValue({ status: "throttled" });
    const res = await POST(request({ email: "a@example.com", password: "pw" }));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBe("900");
    expect(issueSession).not.toHaveBeenCalled();
  });

  it.each([
    ["non-JSON body", "not json"],
    ["missing password", { email: "a@example.com" }],
    ["non-string email", { email: 5, password: "pw" }],
    ["overlong deviceName", { email: "a@example.com", password: "pw", deviceName: "x".repeat(81) }],
  ])("answers 400 for %s without touching credentials", async (_name, body) => {
    const res = await POST(request(body));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Invalid login data" });
    expect(verifyCredentials).not.toHaveBeenCalled();
  });
});
