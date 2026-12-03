import { isHttpUrl } from "./format";

export type EventDraft = { type: string; title: string; details: string; sourceUrl: string };

// Mirrors createVehicleEventRequestSchema in web/src/lib/contracts/vehicle-contracts.ts (title 2-140, details max 5000, http(s) source link).
export function validateEventDraft(draft: EventDraft): string | null {
  const title = draft.title.trim();
  if (title.length < 2 || title.length > 140) return "Title must be 2-140 characters.";
  if (draft.details.trim().length > 5000) return "Details are too long.";
  if (draft.sourceUrl.trim() && !isHttpUrl(draft.sourceUrl)) return "Source link must start with http:// or https://";
  return null;
}
