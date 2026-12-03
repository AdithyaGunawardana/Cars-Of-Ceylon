import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: vi.fn() } } }));
vi.mock("@/lib/account-emails", () => ({ sendPasswordResetEmail: vi.fn(async () => undefined) }));

import { sendPasswordResetEmail } from "@/lib/account-emails";
import { prisma } from "@/lib/prisma";
import { resetRateLimits } from "@/lib/rate-limit";
import { POST } from "./route";

function request(body: unknown, ip = "1.1.1.1") {
  return new Request("http://localhost/api/auth/password/forgot", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify(body),
  });
}

describe("POST /api/auth/password/forgot", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await resetRateLimits();
  });

  it("answers identically for a known and an unknown email (no enumeration)", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({ email: "a@example.com", passwordHash: "h", bannedAt: null } as never);
    const known = await POST(request({ email: "a@example.com" }));
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce(null);
    const unknown = await POST(request({ email: "b@example.com" }));

    expect(known.status).toBe(unknown.status);
    expect(await known.json()).toEqual(await unknown.json());
    expect(sendPasswordResetEmail).toHaveBeenCalledTimes(1);
    expect(sendPasswordResetEmail).toHaveBeenCalledWith("a@example.com");
  });

  it("does not send mail to social-only or banned accounts, but still answers 200", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({ email: "s@example.com", passwordHash: null, bannedAt: null } as never);
    expect((await POST(request({ email: "s@example.com" }))).status).toBe(200);
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({ email: "x@example.com", passwordHash: "h", bannedAt: new Date() } as never);
    expect((await POST(request({ email: "x@example.com" }))).status).toBe(200);
    expect(sendPasswordResetEmail).not.toHaveBeenCalled();
  });

  it("still answers 200 when sending the email fails", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ email: "a@example.com", passwordHash: "h", bannedAt: null } as never);
    vi.mocked(sendPasswordResetEmail).mockRejectedValueOnce(new Error("smtp down"));
    expect((await POST(request({ email: "a@example.com" }))).status).toBe(200);
  });

  it("rejects an invalid email with 400", async () => {
    expect((await POST(request({ email: "nope" }))).status).toBe(400);
  });

  it("rate limits per IP with 429 and Retry-After", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
    for (let i = 0; i < 10; i++) expect((await POST(request({ email: `u${i}@example.com` }))).status).toBe(200);
    const blocked = await POST(request({ email: "z@example.com" }));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBeTruthy();
  });

  it("silently stops sending after 3 requests for the same address (still 200)", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ email: "a@example.com", passwordHash: "h", bannedAt: null } as never);
    for (let i = 0; i < 5; i++) expect((await POST(request({ email: "a@example.com" }))).status).toBe(200);
    expect(sendPasswordResetEmail).toHaveBeenCalledTimes(3);
  });
});
