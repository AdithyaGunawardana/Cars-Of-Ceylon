// NextAuth v4 surfaces an Error thrown from `authorize` to `signIn(..., { redirect: false })` as `result.error`
// (its message). A plain `null` from authorize becomes the generic "CredentialsSignin" error instead.
export const SIGN_IN_THROTTLED_ERROR = "TooManyAttempts";

export const SIGN_IN_INVALID_MESSAGE = "Invalid email or password.";
export const SIGN_IN_THROTTLED_MESSAGE = "Too many sign-in attempts. Please try again in a few minutes.";

// Unknown email, wrong password and banned accounts deliberately share one message.
export function signInErrorMessage(error: string | null | undefined): string {
  return error === SIGN_IN_THROTTLED_ERROR ? SIGN_IN_THROTTLED_MESSAGE : SIGN_IN_INVALID_MESSAGE;
}
