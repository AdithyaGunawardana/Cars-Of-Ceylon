import { ApiError } from "./api-client";
import { describeApiError } from "./errors";
import { classifyLoadFailure } from "./load-failure";

describe("classifyLoadFailure", () => {
  it("maps a 404 to the not-found state", () => {
    expect(classifyLoadFailure(new ApiError("Not found", 404), "Vehicle not found", "Failed")).toEqual({ kind: "not-found", title: "Vehicle not found" });
  });

  it("keeps the generic error for a 500", () => {
    const error = new ApiError("Boom", 500);
    expect(classifyLoadFailure(error, "Vehicle not found", "Failed")).toEqual({ kind: "error", message: describeApiError(error, "Failed") });
  });

  it("keeps the generic error for a network error", () => {
    const error = new TypeError("Network request failed");
    expect(classifyLoadFailure(error, "User not found", "Failed")).toEqual({ kind: "error", message: describeApiError(error, "Failed") });
  });
});
