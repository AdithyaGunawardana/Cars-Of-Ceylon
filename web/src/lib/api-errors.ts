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

// Reads a JSON request body. Malformed, empty or unreadable bodies yield null, which every route schema
// rejects with 400 (zod objects reject null, arrays and strings too), so a bad body can never throw a 500.
export async function parseJsonBody(request: Request): Promise<unknown> {
  return request.json().catch(() => null);
}

// True for a Prisma known-request error with the given code (P2002 unique, P2025 record not found).
export function hasPrismaCode(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === code && (error as { name?: unknown }).name === "PrismaClientKnownRequestError";
}
