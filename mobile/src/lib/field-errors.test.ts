import { ApiError } from "./api-client";
import { splitApiFieldErrors } from "./field-errors";

const known = ["uniqueIdentifier", "year", "reason"] as const;

describe("splitApiFieldErrors", () => {
  it("maps zod flatten fieldErrors to known fields", () => {
    const error = new ApiError("Invalid vehicle data", 400, { formErrors: [], fieldErrors: { year: ["Too big"], uniqueIdentifier: ["Too short", "Bad"] } });
    expect(splitApiFieldErrors(error, known, "x")).toEqual({ fields: { year: "Too big", uniqueIdentifier: "Too short; Bad" }, general: null });
  });

  it("maps the report reason rule", () => {
    const error = new ApiError("Invalid", 400, { formErrors: [], fieldErrors: { reason: ["Too small: expected string to have >=5 characters"] } });
    expect(splitApiFieldErrors(error, known, "x").fields.reason).toBe("Too small: expected string to have >=5 characters");
  });

  it("keeps unknown fields and form errors as general text", () => {
    const error = new ApiError("Invalid", 400, { formErrors: ["Nope"], fieldErrors: { attributes: ["Bad"], year: ["Too big"] } });
    expect(splitApiFieldErrors(error, known, "x")).toEqual({ fields: { year: "Too big" }, general: "attributes: Bad\nNope" });
  });

  it("falls back to the message for errors without details", () => {
    expect(splitApiFieldErrors(new ApiError("Request failed (500)", 500), known, "x")).toEqual({ fields: {}, general: "Request failed (500)" });
    expect(splitApiFieldErrors("weird", known, "fallback")).toEqual({ fields: {}, general: "fallback" });
  });

  it("falls back to the message when details hold no usable rules", () => {
    const error = new ApiError("Invalid", 400, { formErrors: [], fieldErrors: {} });
    expect(splitApiFieldErrors(error, known, "x").general).toBe("Invalid");
  });
});
