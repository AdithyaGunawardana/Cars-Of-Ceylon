import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  deleteMany: vi.fn(),
  create: vi.fn((args: unknown) => args),
  findUnique: vi.fn(),
  $transaction: vi.fn(),
}));
vi.mock("@/lib/prisma", () => ({
  prisma: {
    verificationToken: { deleteMany: store.deleteMany, create: store.create, findUnique: store.findUnique },
    $transaction: store.$transaction,
  },
}));

import { consumeToken, issueToken, TOKEN_TTL_MS } from "./auth-tokens";

const sha = (value: string) => createHash("sha256").update(value).digest("hex");

beforeEach(() => vi.useRealTimers());

describe("auth tokens", () => {
  it("stores only a hash, lowercases the email and replaces earlier tokens", async () => {
    const token = await issueToken("reset", "User@Example.com");
    expect(store.deleteMany).toHaveBeenCalledWith({ where: { identifier: "reset:user@example.com" } });
    const data = store.create.mock.calls[0][0] as { data: { identifier: string; token: string; expires: Date } };
    expect(data.data.token).toBe(sha(token));
    expect(data.data.token).not.toBe(token);
    expect(data.data.expires.getTime()).toBeGreaterThan(Date.now() + TOKEN_TTL_MS.reset - 5000);
  });

  it("consumes a valid token and returns the email", async () => {
    store.findUnique.mockResolvedValue({ identifier: "verify:a@b.com", expires: new Date(Date.now() + 10_000) });
    store.deleteMany.mockResolvedValue({ count: 1 });
    expect(await consumeToken("verify", "tok")).toBe("a@b.com");
    expect(store.findUnique).toHaveBeenCalledWith({ where: { token: sha("tok") } });
  });

  it("rejects unknown, wrong-purpose, expired and already-used tokens", async () => {
    store.findUnique.mockResolvedValueOnce(null);
    expect(await consumeToken("reset", "x")).toBeNull();

    store.findUnique.mockResolvedValueOnce({ identifier: "verify:a@b.com", expires: new Date(Date.now() + 10_000) });
    expect(await consumeToken("reset", "x")).toBeNull();

    store.findUnique.mockResolvedValueOnce({ identifier: "reset:a@b.com", expires: new Date(Date.now() - 1) });
    store.deleteMany.mockResolvedValueOnce({ count: 1 });
    expect(await consumeToken("reset", "x")).toBeNull();

    store.findUnique.mockResolvedValueOnce({ identifier: "reset:a@b.com", expires: new Date(Date.now() + 10_000) });
    store.deleteMany.mockResolvedValueOnce({ count: 0 });
    expect(await consumeToken("reset", "x")).toBeNull();
  });
});
