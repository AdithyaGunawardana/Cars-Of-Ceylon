import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api-auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-auth")>()),
  requireSession: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique: vi.fn() } } }));
vi.mock("@/lib/account-emails", () => ({ sendVerificationEmail: vi.fn(async () => undefined) }));

import { sendVerificationEmail } from "@/lib/account-emails";
import { requireSession } from "@/lib/api-auth";
import { prisma } from "@/lib/prisma";
import { resetRateLimits } from "@/lib/rate-limit";
import { POST } from "./route";

describe("POST /api/auth/verify/send", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    await resetRateLimits();
    vi.mocked(requireSession).mockResolvedValue({ ok: true, userId: "u1" } as never);
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ email: "a@example.com", emailVerified: null } as never);
  });

  it("requires a session", async () => {
    vi.mocked(requireSession).mockResolvedValue({ ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) } as never);
    const response = await POST();
    expect(response.status).toBe(401);
    expect(sendVerificationEmail).not.toHaveBeenCalled();
  });

  it("sends the verification email to the signed-in account", async () => {
    const response = await POST();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(sendVerificationEmail).toHaveBeenCalledWith("a@example.com");
  });

  it("returns 409 and sends nothing when already verified", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ email: "a@example.com", emailVerified: new Date() } as never);
    const response = await POST();
    expect(response.status).toBe(409);
    expect(sendVerificationEmail).not.toHaveBeenCalled();
  });

  it("returns 401 when the user no longer exists", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
    expect((await POST()).status).toBe(401);
  });

  it("rate limits to 3 per hour per user with 429 and Retry-After", async () => {
    for (let i = 0; i < 3; i++) expect((await POST()).status).toBe(200);
    const blocked = await POST();
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("Retry-After")).toBeTruthy();
    expect(sendVerificationEmail).toHaveBeenCalledTimes(3);
  });
});
