import { isHttpUrl } from "./format";

// Mirrors httpUrlSchema .max(500) in web/src/lib/contracts/vehicle-contracts.ts.
export const SOURCE_URL_MAX = 500;

export type EventDraft = { type: string; title: string; details: string; sourceUrl: string };

// Mirrors createVehicleEventRequestSchema in web/src/lib/contracts/vehicle-contracts.ts (title 2-140, details max 5000, http(s) source link).
export function validateEventDraft(draft: EventDraft): string | null {
  const title = draft.title.trim();
  if (title.length < 2 || title.length > 140) return "Title must be 2-140 characters.";
  if (draft.details.trim().length > 5000) return "Details are too long.";
  const sourceUrl = draft.sourceUrl.trim();
  if (sourceUrl && !isHttpUrl(sourceUrl)) return "Source link must start with http:// or https://";
  if (sourceUrl.length > SOURCE_URL_MAX) return `Source link must be at most ${SOURCE_URL_MAX} characters.`;
  return null;
}
