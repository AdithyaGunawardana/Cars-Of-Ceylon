import { photoUploaderLabel } from "./photo-uploader";

describe("photoUploaderLabel", () => {
  it("shows the name when present", () => {
    expect(photoUploaderLabel({ name: " Nimal " })).toBe("Added by Nimal");
  });
  it("returns null for a null or blank name", () => {
    expect(photoUploaderLabel({ name: null })).toBeNull();
    expect(photoUploaderLabel({ name: " " })).toBeNull();
  });
  it("returns null when the field is missing", () => {
    expect(photoUploaderLabel(undefined)).toBeNull();
    expect(photoUploaderLabel(null)).toBeNull();
  });
});
