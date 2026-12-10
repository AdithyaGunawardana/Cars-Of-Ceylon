import { afterEach, describe, expect, it, vi } from "vitest";
import { register } from "@/instrumentation";

describe("instrumentation register", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("accepts a valid RATE_LIMIT_STORE", async () => {
    vi.stubEnv("RATE_LIMIT_STORE", "postgres");
    await expect(register()).resolves.toBeUndefined();
  });

  it("accepts an empty RATE_LIMIT_STORE (defaults to memory)", async () => {
    vi.stubEnv("RATE_LIMIT_STORE", "");
    await expect(register()).resolves.toBeUndefined();
  });

  it("fails fast on an unknown RATE_LIMIT_STORE", async () => {
    vi.stubEnv("RATE_LIMIT_STORE", "redis");
    await expect(register()).rejects.toThrow(/Unknown RATE_LIMIT_STORE "redis"/);
  });
});
