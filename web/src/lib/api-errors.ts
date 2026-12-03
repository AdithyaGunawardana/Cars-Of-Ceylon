import { NextResponse } from "next/server";
import type { ZodError } from "zod";

// Shared error envelope for API routes: { error: string, details?: unknown } (docs/API_CONTRACTS.md).
// Web and mobile clients depend on this exact shape, so the body and headers must stay byte-identical
// to the inline `NextResponse.json({ error, details? }, { status, headers? })` calls this replaces.
export type ApiErrorOptions = {
  details?: unknown;
  headers?: HeadersInit;
};

export function apiError(message: string, status: number, opts?: ApiErrorOptions) {
  const body = opts?.details === undefined ? { error: message } : { error: message, details: opts.details };
  return NextResponse.json(body, { status, headers: opts?.headers });
}

// 400 response for a failed zod parse: field errors go under `details` in zod's flatten() shape.
export function validationError(message: string, error: ZodError) {
  return apiError(message, 400, { details: error.flatten() });
}
