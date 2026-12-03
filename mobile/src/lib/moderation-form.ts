// Mirrors web/src/lib/contracts/moderation-contracts.ts: reason is trimmed, 3-1000 characters.
export const MODERATION_REASON_MIN = 3;
export const MODERATION_REASON_MAX = 1000;

/** Returns an error message, or null when valid. A blank optional reason (ban lift) is allowed. */
export function validateModerationReason(reason: string, required: boolean): string | null {
  const length = reason.trim().length;
  if (length === 0 && !required) return null;
  if (length < MODERATION_REASON_MIN) return `Give a reason (at least ${MODERATION_REASON_MIN} characters).`;
  if (length > MODERATION_REASON_MAX) return `The reason must be at most ${MODERATION_REASON_MAX} characters.`;
  return null;
}
