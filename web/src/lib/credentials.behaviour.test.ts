import bcrypt from "bcryptjs";
import { describe, expect, it, vi } from "vitest";

const findUnique = vi.hoisted(() => vi.fn());
const rateLimit = vi.hoisted(() => vi.fn());
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique } } }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit }));

import { verifyCredentials } from "./credentials";

const hash = bcrypt.hashSync("correct-password", 4);
const user = { id: "u1", email: "a@b.com", name: "A", image: null, passwordHash: hash, bannedAt: null };

describe("verifyCredentials", () => {
  it("rejects malformed input without touching the database", async () => {
    expect(await verifyCredentials({ email: "nope", password: "x" }, "1.1.1.1")).toEqual({ status: "invalid" });
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("reports throttled when the rate limit is exhausted", async () => {
    rateLimit.mockReturnValue({ allowed: false });
    expect(await verifyCredentials({ email: "a@b.com", password: "correct-password" }, "1.1.1.1")).toEqual({ status: "throttled" });
  });

  it("accepts a correct password and normalises the email", async () => {
    rateLimit.mockReturnValue({ allowed: true });
    findUnique.mockResolvedValue(user);
    const result = await verifyCredentials({ email: " A@B.com ", password: "correct-password" }, "1.1.1.1");
    expect(findUnique).toHaveBeenCalledWith({ where: { email: "a@b.com" } });
    expect(result).toEqual({ status: "ok", user: { id: "u1", email: "a@b.com", name: "A", image: null } });
  });

  it("rejects wrong passwords, banned users and users without a password", async () => {
    rateLimit.mockReturnValue({ allowed: true });
    findUnique.mockResolvedValueOnce(user);
    expect(await verifyCredentials({ email: "a@b.com", password: "wrong-password" }, "ip")).toEqual({ status: "invalid" });
    findUnique.mockResolvedValueOnce({ ...user, bannedAt: new Date() });
    expect(await verifyCredentials({ email: "a@b.com", password: "correct-password" }, "ip")).toEqual({ status: "invalid" });
    findUnique.mockResolvedValueOnce({ ...user, passwordHash: null });
    expect(await verifyCredentials({ email: "a@b.com", password: "correct-password" }, "ip")).toEqual({ status: "invalid" });
    findUnique.mockResolvedValueOnce(null);
    expect(await verifyCredentials({ email: "a@b.com", password: "correct-password" }, "ip")).toEqual({ status: "invalid" });
  });
});
