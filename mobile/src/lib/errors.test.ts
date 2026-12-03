import { ApiError } from "./api-client";
import { describeApiError } from "./errors";

describe("describeApiError", () => {
  it("names the password rule for a 400 with fieldErrors.password", () => {
    const error = new ApiError("Invalid register data", 400, { formErrors: [], fieldErrors: { password: ["Too small: expected string to have >=8 characters"] } });
    expect(describeApiError(error, "x")).toBe("Password: Too small: expected string to have >=8 characters");
  });

  it("lists every failing field with a readable label", () => {
    const error = new ApiError("Invalid", 400, { fieldErrors: { currentPassword: ["Required"], name: ["Too short", "Bad"] } });
    expect(describeApiError(error, "x")).toBe("Current password: Required\nName: Too short; Bad");
  });

  it("includes form-level errors", () => {
    const error = new ApiError("Invalid", 400, { formErrors: ["Passwords must differ"], fieldErrors: {} });
    expect(describeApiError(error, "x")).toBe("Passwords must differ");
  });

  it("falls back to the message when there are no details", () => {
    expect(describeApiError(new ApiError("Nope", 409), "x")).toBe("Nope");
    expect(describeApiError(new ApiError("Nope", 400, { fieldErrors: {} }), "x")).toBe("Nope");
    expect(describeApiError(new Error("boom"), "x")).toBe("boom");
    expect(describeApiError("weird", "fallback")).toBe("fallback");
  });
});
