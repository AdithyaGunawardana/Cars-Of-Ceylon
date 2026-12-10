import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ verifyCredentials: vi.fn() }));

vi.mock("next-auth", () => ({ getServerSession: vi.fn() }));
vi.mock("next/headers", () => ({ headers: vi.fn() }));
vi.mock("@next-auth/prisma-adapter", () => ({ PrismaAdapter: () => ({}) }));
vi.mock("@/lib/credentials", () => ({ verifyCredentials: mocks.verifyCredentials }));
vi.mock("@/lib/prisma", () => ({ prisma: {} }));
vi.mock("@/lib/read-url", () => ({ resolveNullableReadUrl: vi.fn() }));

import { authOptions } from "@/auth";
import { SIGN_IN_THROTTLED_ERROR, signInErrorMessage } from "@/lib/sign-in-errors";

type Authorize = (credentials: unknown, req: unknown) => Promise<unknown>;
const credentialsProvider = authOptions.providers.find((p) => p.id === "credentials") as unknown as { options: { authorize: Authorize } };
const authorize = (credentials: unknown = { email: "a@x.com", password: "password1" }) =>
  credentialsProvider.options.authorize(credentials, { headers: { "x-forwarded-for": "1.2.3.4" } });

beforeEach(() => vi.resetAllMocks());

describe("credentials authorize", () => {
  it("throws the throttled error so the login form can explain it", async () => {
    mocks.verifyCredentials.mockResolvedValue({ status: "throttled" });
    const error = await authorize().catch((e: Error) => e);
    expect((error as Error).message).toBe(SIGN_IN_THROTTLED_ERROR);
    expect(signInErrorMessage((error as Error).message)).toMatch(/too many/i);
    expect(mocks.verifyCredentials).toHaveBeenCalledWith(expect.anything(), "1.2.3.4");
  });

  it("returns null for invalid credentials (unknown, wrong password and banned look the same)", async () => {
    mocks.verifyCredentials.mockResolvedValue({ status: "invalid" });
    await expect(authorize()).resolves.toBeNull();
  });

  it("returns the user when the credentials are valid", async () => {
    mocks.verifyCredentials.mockResolvedValue({ status: "ok", user: { id: "u1", email: "a@x.com", name: "A", image: null } });
    await expect(authorize()).resolves.toEqual({ id: "u1", email: "a@x.com", name: "A", image: null });
  });
});
