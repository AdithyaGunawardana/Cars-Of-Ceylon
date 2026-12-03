export const OFFLINE_MESSAGE = "No connection. Check your internet and try again.";
export const TIMEOUT_MESSAGE = "Server took too long to respond. Please try again.";

/** Maps a thrown fetch failure to user-facing text: aborts are timeouts, everything else is treated as offline. */
export function networkErrorMessage(error: unknown): string {
  const name = typeof error === "object" && error !== null ? (error as { name?: unknown }).name : undefined;
  return name === "AbortError" ? TIMEOUT_MESSAGE : OFFLINE_MESSAGE;
}
