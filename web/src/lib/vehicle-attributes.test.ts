import { describe, expect, it } from "vitest";
import { attributesFromFormData, labelForOption, readAttributes, vehicleAttributesSchema } from "./vehicle-attributes";

function build(entries: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) data.set(key, value);
  return data;
}

describe("vehicle attributes", () => {
  it("labels options in sentence case", () => {
    expect(labelForOption("AUTOMATIC")).toBe("Automatic");
  });

  it("returns null when no attribute fields are filled", () => {
    expect(attributesFromFormData(build({ attr_color: "   " }))).toBeNull();
  });

  it("parses trimmed strings and numbers from form data", () => {
    const result = attributesFromFormData(build({ attr_color: " Red ", attr_engineCc: "1500", attr_fuelType: "PETROL" }));
    expect(result).toEqual({ color: "Red", engineCc: 1500, fuelType: "PETROL" });
    expect(vehicleAttributesSchema.safeParse(result).success).toBe(true);
  });

  it("rejects unknown keys and out-of-range values", () => {
    expect(vehicleAttributesSchema.safeParse({ foo: 1 }).success).toBe(false);
    expect(vehicleAttributesSchema.safeParse({ engineCc: 0 }).success).toBe(false);
    expect(vehicleAttributesSchema.safeParse({ fuelType: "STEAM" }).success).toBe(false);
  });

  it("readAttributes falls back to an empty object for invalid stored JSON", () => {
    expect(readAttributes({ color: "Blue" })).toEqual({ color: "Blue" });
    expect(readAttributes({ color: "Blue", legacy: true })).toEqual({});
    expect(readAttributes(null)).toEqual({});
  });
});
