import { describe, expect, it } from "vitest";
import { SIGN_IN_INVALID_MESSAGE, SIGN_IN_THROTTLED_ERROR, SIGN_IN_THROTTLED_MESSAGE, signInErrorMessage } from "@/lib/sign-in-errors";

describe("signInErrorMessage", () => {
  it("explains throttling", () => {
    expect(signInErrorMessage(SIGN_IN_THROTTLED_ERROR)).toBe(SIGN_IN_THROTTLED_MESSAGE);
  });

  it.each(["CredentialsSignin", "", null, undefined, "Anything else"])("uses the generic message for %s", (error) => {
    expect(signInErrorMessage(error)).toBe(SIGN_IN_INVALID_MESSAGE);
  });
});
