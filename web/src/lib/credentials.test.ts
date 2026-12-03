import { beforeEach, describe, expect, it, vi } from "vitest";

const { findUnique, compare } = vi.hoisted(() => ({ findUnique: vi.fn(), compare: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { user: { findUnique } } }));
vi.mock("bcryptjs", () => ({ default: { compare } }));

import { verifyCredentials } from "./credentials";

const creds = { email: "a@example.com", password: "password123" };
const base = { id: "u1", email: "a@example.com", name: null, image: null };
let n = 0;
const ip = () => `10.0.0.${++n}`;

describe("verifyCredentials constant-time", () => {
  beforeEach(() => {
    findUnique.mockReset();
    compare.mockReset();
    compare.mockResolvedValue(false);
  });

  it("runs bcrypt once for an unknown email", async () => {
    findUnique.mockResolvedValue(null);
    expect(await verifyCredentials(creds, ip())).toEqual({ status: "invalid" });
    expect(compare).toHaveBeenCalledTimes(1);
    expect(compare.mock.calls[0][1]).toMatch(/^\$2[aby]\$12\$/);
  });

  it("runs bcrypt once for a user without a password", async () => {
    findUnique.mockResolvedValue({ ...base, passwordHash: null, bannedAt: null });
    expect(await verifyCredentials(creds, ip())).toEqual({ status: "invalid" });
    expect(compare).toHaveBeenCalledTimes(1);
  });

  it("runs bcrypt once for a banned user even with a matching password", async () => {
    compare.mockResolvedValue(true);
    findUnique.mockResolvedValue({ ...base, passwordHash: "real", bannedAt: new Date() });
    expect(await verifyCredentials(creds, ip())).toEqual({ status: "invalid" });
    expect(compare).toHaveBeenCalledTimes(1);
  });

  it("still returns ok for a valid user and invalid for a wrong password", async () => {
    findUnique.mockResolvedValue({ ...base, passwordHash: "real", bannedAt: null });
    compare.mockResolvedValue(true);
    expect((await verifyCredentials(creds, ip())).status).toBe("ok");
    compare.mockResolvedValue(false);
    expect(await verifyCredentials(creds, ip())).toEqual({ status: "invalid" });
    expect(compare).toHaveBeenCalledTimes(2);
  });
});
