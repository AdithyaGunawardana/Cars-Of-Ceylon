import { photoAccessibilityLabel } from "./photo-label";

describe("photoAccessibilityLabel", () => {
  it("prefers the caption", () => {
    expect(photoAccessibilityLabel({ caption: " Front view ", vehicle: { manufacturer: "Toyota", model: "Prius" } })).toBe("Front view");
  });
  it("falls back to the vehicle name", () => {
    expect(photoAccessibilityLabel({ caption: null, vehicle: { manufacturer: "Toyota", model: "Prius" } })).toBe("Photo of Toyota Prius");
    expect(photoAccessibilityLabel({ caption: "  ", vehicle: { manufacturer: "Toyota" } })).toBe("Photo of Toyota");
  });
  it("falls back to a generic label", () => {
    expect(photoAccessibilityLabel({})).toBe("Vehicle photo");
    expect(photoAccessibilityLabel({ caption: null, vehicle: { manufacturer: " ", model: "" } })).toBe("Vehicle photo");
  });
});
