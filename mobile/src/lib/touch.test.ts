import { HIT_SLOP_BUTTON, HIT_SLOP_LINK, hitSlopFor } from "./touch";

describe("touch", () => {
  it("grows small boxes toward 44pt", () => {
    expect(hitSlopFor(24, 24)).toEqual({ top: 10, bottom: 10, left: 10, right: 10 });
  });
  it("adds nothing to boxes already 44pt or larger", () => {
    expect(hitSlopFor(60, 44)).toEqual({ top: 0, bottom: 0, left: 0, right: 0 });
  });
  it("caps the growth", () => {
    expect(hitSlopFor(0, 0).top).toBe(12);
  });
  it("exposes shared constants", () => {
    expect(HIT_SLOP_BUTTON.top).toBe(10);
    expect(HIT_SLOP_LINK.left).toBe(12);
  });
});
