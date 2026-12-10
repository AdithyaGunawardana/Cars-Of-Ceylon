// Mirrors web/src/lib/contracts/user-contracts.ts (updateAccountSchema, changePasswordSchema), the register route schema
// in web/src/app/api/auth/register/route.ts, and photo-contracts.ts (caption).
export const NAME_MIN = 2;
export const NAME_MAX = 100;
export const BIO_MAX = 500;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
export const CAPTION_MAX = 500;

/** Name is trimmed, 2-100 characters. Returns an error message or null. */
export function validateName(name: string): string | null {
  const length = name.trim().length;
  if (length < NAME_MIN) return `Enter your name (at least ${NAME_MIN} characters).`;
  if (length > NAME_MAX) return `The name must be at most ${NAME_MAX} characters.`;
  return null;
}

/** Bio is trimmed, at most 500 characters. */
export function validateBio(bio: string): string | null {
  return bio.trim().length > BIO_MAX ? `The bio must be at most ${BIO_MAX} characters.` : null;
}

/** New or registration password: 8-128 characters, not trimmed. */
export function validateNewPassword(password: string): string | null {
  if (password.length < PASSWORD_MIN) return `The password must be at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX) return `The password must be at most ${PASSWORD_MAX} characters.`;
  return null;
}

/** Photo caption is trimmed, at most 500 characters; empty clears it. */
export function validateCaption(caption: string): string | null {
  return caption.trim().length > CAPTION_MAX ? `The caption must be at most ${CAPTION_MAX} characters.` : null;
}
