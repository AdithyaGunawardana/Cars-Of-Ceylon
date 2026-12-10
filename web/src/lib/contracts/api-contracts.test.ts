import { describe, expect, it } from "vitest";
import { apiErrorSchema } from "@/lib/contracts/api-contracts";

describe("apiErrorSchema", () => {
  it("accepts error with optional details of any type", () => {
    expect(apiErrorSchema.safeParse({ error: "x" }).success).toBe(true);
    expect(apiErrorSchema.safeParse({ error: "x", details: { a: 1 } }).success).toBe(true);
  });
  it("requires a non-empty string error", () => {
    expect(apiErrorSchema.safeParse({}).success).toBe(false);
    expect(apiErrorSchema.safeParse({ error: "" }).success).toBe(false);
    expect(apiErrorSchema.safeParse({ error: 1 }).success).toBe(false);
  });
  it("strips unknown keys", () => {
    const r = apiErrorSchema.safeParse({ error: "x", other: 1 });
    expect(r.success && "other" in r.data).toBe(false);
  });
});
