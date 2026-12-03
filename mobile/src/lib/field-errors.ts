import { ApiError } from "./api-client";
import { describeApiError } from "./errors";

// Maps the API's validation answer to form fields. The web API returns zod's flatten() shape in `details`:
// { formErrors: string[], fieldErrors: { [field]: string[] } } (see web/src/app/api/vehicles/route.ts and
// web/src/app/api/moderation/content/route.ts). describeApiError in ./errors reads the same shape for one-line text.

export type FieldErrorSplit<K extends string> = {
  /** One message per known field (several rules joined with "; "). */
  fields: Partial<Record<K, string>>;
  /** Everything that has no field of its own (form-level errors, unknown fields, non-validation errors). */
  general: string | null;
};

function rulesText(rules: unknown) {
  return Array.isArray(rules) ? rules.filter((rule): rule is string => typeof rule === "string" && rule.length > 0).join("; ") : "";
}

export function splitApiFieldErrors<K extends string>(error: unknown, known: readonly K[], fallback: string): FieldErrorSplit<K> {
  const fields: Partial<Record<K, string>> = {};
  if (!(error instanceof ApiError) || !error.details || typeof error.details !== "object") {
    return { fields, general: describeApiError(error, fallback) };
  }
  const { fieldErrors, formErrors } = error.details as { fieldErrors?: unknown; formErrors?: unknown };
  const leftover: string[] = [];
  if (fieldErrors && typeof fieldErrors === "object") {
    for (const [field, rules] of Object.entries(fieldErrors as Record<string, unknown>)) {
      const text = rulesText(rules);
      if (!text) continue;
      if ((known as readonly string[]).includes(field)) fields[field as K] = text;
      else leftover.push(`${field}: ${text}`);
    }
  }
  if (Array.isArray(formErrors)) leftover.push(...formErrors.filter((rule): rule is string => typeof rule === "string" && rule.length > 0));
  if (Object.keys(fields).length === 0 && leftover.length === 0) return { fields, general: describeApiError(error, fallback) };
  return { fields, general: leftover.length > 0 ? leftover.join("\n") : null };
}
