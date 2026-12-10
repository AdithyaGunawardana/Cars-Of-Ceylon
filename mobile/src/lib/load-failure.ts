import { ApiError } from "./api-client";
import { describeApiError } from "./errors";

export type LoadFailure = { kind: "not-found"; title: string } | { kind: "error"; message: string };

// Decides how a detail screen presents a failed load: a 404 becomes a dedicated not-found state,
// anything else (500, network, ...) keeps the existing generic message.
export function classifyLoadFailure(error: unknown, notFoundTitle: string, fallback: string): LoadFailure {
  if (error instanceof ApiError && error.notFound) return { kind: "not-found", title: notFoundTitle };
  return { kind: "error", message: describeApiError(error, fallback) };
}
