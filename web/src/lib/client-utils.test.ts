import { describe, expect, it } from "vitest";
import { isHttpUrl, isoToLocalInput, localInputToIso, readApiError } from "./client-utils";

describe("client-utils", () => {
  it("readApiError returns the API message or the fallback", async () => {
    expect(await readApiError(Response.json({ error: "Nope" }), "fb")).toBe("Nope");
    expect(await readApiError(Response.json({}), "fb")).toBe("fb");
    expect(await readApiError(new Response("not json"), "fb")).toBe("fb");
  });

  it("localInputToIso converts valid values and rejects bad ones", () => {
    expect(localInputToIso("2024-05-01T10:30")).toBe(new Date("2024-05-01T10:30").toISOString());
    expect(localInputToIso("garbage")).toBeNull();
    expect(localInputToIso("")).toBeNull();
    expect(localInputToIso(undefined)).toBeNull();
  });

  it("isoToLocalInput round-trips with localInputToIso", () => {
    expect(isoToLocalInput(localInputToIso("2024-05-01T10:30"))).toBe("2024-05-01T10:30");
    expect(isoToLocalInput("bad")).toBe("");
    expect(isoToLocalInput(null)).toBe("");
  });

  it("isHttpUrl only accepts http(s) links", () => {
    expect(isHttpUrl("https://a.example")).toBe(true);
    expect(isHttpUrl("HTTP://a.example")).toBe(true);
    expect(isHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isHttpUrl(null)).toBe(false);
  });
});
