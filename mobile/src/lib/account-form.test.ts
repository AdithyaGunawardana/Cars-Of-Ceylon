import { validateBio, validateCaption, validateName, validateNewPassword } from "./account-form";

describe("account and photo text limits", () => {
  it("name is 2-100 after trim", () => {
    expect(validateName("ab")).toBeNull();
    expect(validateName("x".repeat(100))).toBeNull();
    expect(validateName(" a ")).not.toBeNull();
    expect(validateName("x".repeat(101))).not.toBeNull();
  });

  it("bio is at most 500", () => {
    expect(validateBio("")).toBeNull();
    expect(validateBio("x".repeat(500))).toBeNull();
    expect(validateBio("x".repeat(501))).not.toBeNull();
  });

  it("password is 8-128 and not trimmed", () => {
    expect(validateNewPassword("1234567")).not.toBeNull();
    expect(validateNewPassword("12345678")).toBeNull();
    expect(validateNewPassword("        ")).toBeNull();
    expect(validateNewPassword("x".repeat(128))).toBeNull();
    expect(validateNewPassword("x".repeat(129))).not.toBeNull();
  });

  it("caption is at most 500 after trim", () => {
    expect(validateCaption("")).toBeNull();
    expect(validateCaption(`${"x".repeat(500)}  `)).toBeNull();
    expect(validateCaption("x".repeat(501))).not.toBeNull();
  });
});
