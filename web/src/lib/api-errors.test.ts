import { describe, expect, it } from "vitest";
import { z } from "zod";
import { apiError, validationError } from "@/lib/api-errors";

describe("apiError", () => {
  it("returns { error } with the given status and no extra body keys", async () => {
    const response = apiError("Vehicle not found", 404);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "Vehicle not found" });
  });

  it("serialises exactly like the inline NextResponse.json it replaces", async () => {
    const response = apiError("Invalid vehicle id", 400);
    expect(await response.text()).toBe(JSON.stringify({ error: "Invalid vehicle id" }));
  });

  it("includes details after error when provided", async () => {
    const response = apiError("Invalid data", 400, { details: { fieldErrors: { name: ["Required"] } } });
    expect(response.status).toBe(400);
    expect(await response.text()).toBe(JSON.stringify({ error: "Invalid data", details: { fieldErrors: { name: ["Required"] } } }));
  });

  it("omits details when undefined", async () => {
    const response = apiError("Nope", 409, { details: undefined });
    expect(await response.json()).toEqual({ error: "Nope" });
  });

  it("keeps falsy details values that are not undefined", async () => {
    const response = apiError("Nope", 400, { details: null });
    expect(await response.json()).toEqual({ error: "Nope", details: null });
  });

  it("sets headers such as Retry-After", () => {
    const response = apiError("Too many requests", 429, { headers: { "Retry-After": "900" } });
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("900");
    expect(response.headers.get("content-type")).toContain("application/json");
  });

  it("sets no Retry-After header when none is given", () => {
    expect(apiError("Unauthorized", 401).headers.get("Retry-After")).toBeNull();
  });
});

describe("validationError", () => {
  it("returns 400 with zod flatten() details", async () => {
    const parsed = z.object({ name: z.string().min(1), year: z.number() }).safeParse({ name: "", year: "x" });
    if (parsed.success) throw new Error("expected a parse failure");
    const response = validationError("Invalid vehicle data", parsed.error);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: "Invalid vehicle data", details: parsed.error.flatten() });
  });

  it("matches the inline body byte for byte", async () => {
    const parsed = z.object({ email: z.string().email() }).safeParse({ email: "bad" });
    if (parsed.success) throw new Error("expected a parse failure");
    const inline = JSON.stringify({ error: "Invalid registration data", details: parsed.error.flatten() });
    expect(await validationError("Invalid registration data", parsed.error).text()).toBe(inline);
  });
});
