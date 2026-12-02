import { ApiError } from "./api-client";

// "currentPassword" -> "Current password"
function fieldLabel(key: string) {
  const spaced = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

// The API answers validation failures with { error, details: { fieldErrors: { field: [rules] }, formErrors } }.
// The plain `error` is vague ("Invalid register data"), so name each failing field and its rule.
export function describeApiError(error: unknown, fallback: string): string {
  if (!(error instanceof Error)) return fallback;
  if (error instanceof ApiError && error.details && typeof error.details === "object") {
    const { fieldErrors, formErrors } = error.details as { fieldErrors?: unknown; formErrors?: unknown };
    const lines: string[] = [];
    if (fieldErrors && typeof fieldErrors === "object") {
      for (const [field, rules] of Object.entries(fieldErrors as Record<string, unknown>)) {
        const text = Array.isArray(rules) ? rules.filter((rule): rule is string => typeof rule === "string" && rule.length > 0).join("; ") : "";
        if (text) lines.push(`${fieldLabel(field)}: ${text}`);
      }
    }
    if (Array.isArray(formErrors)) lines.push(...formErrors.filter((rule): rule is string => typeof rule === "string" && rule.length > 0));
    if (lines.length > 0) return lines.join("\n");
  }
  return error.message;
}
