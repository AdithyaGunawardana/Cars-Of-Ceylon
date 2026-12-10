import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { validationError, parseJsonBody } from "@/lib/api-errors";
import { errorResponse, requireSession } from "@/lib/api-auth";
import { changePasswordSchema } from "@/lib/contracts/user-contracts";
import { issueSession } from "@/lib/mobile-tokens";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";

// Change the signed-in user's password; requires the current password.
export async function POST(request: Request) {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  // Throttle guessing of the current password from a hijacked session.
  const limit = await rateLimit(`password-change:${auth.userId}`, 5, 15 * 60 * 1000);
  if (!limit.allowed) {
    return errorResponse("Too many attempts. Please try again later.", 429, {
      headers: { "Retry-After": String(limit.retryAfterSeconds) },
    });
  }

  const parsed = changePasswordSchema.safeParse(await parseJsonBody(request));
  if (!parsed.success) {
    return validationError("Invalid password data", parsed.error);
  }

  const user = await prisma.user.findUnique({ where: { id: auth.userId }, select: { passwordHash: true } });
  if (!user) return errorResponse("Unauthorized", 401);
  if (!user.passwordHash) {
    return errorResponse("This account has no password set.", 400);
  }

  const matches = await bcrypt.compare(parsed.data.currentPassword, user.passwordHash);
  if (!matches) return errorResponse("Current password is incorrect.", 403);

  const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
  // Session issue times are whole seconds, so cut off at a whole second: a session started right after this
  // change (same second) must stay valid.
  const cutoff = new Date(Math.floor(Date.now() / 1000) * 1000);
  const [, , account] = await prisma.$transaction([
    // Same mechanism as a password reset: every earlier web session and mobile device is signed out ...
    prisma.user.update({ where: { id: auth.userId }, data: { passwordHash, sessionsValidAfter: cutoff } }),
    prisma.mobileRefreshToken.updateMany({ where: { userId: auth.userId, revokedAt: null }, data: { revokedAt: new Date() } }),
    prisma.user.findUniqueOrThrow({ where: { id: auth.userId }, select: { email: true } }),
  ]);

  // ... and the caller gets a fresh session of its own. The app (Bearer token) receives a new token pair to store;
  // a browser re-signs in with the new password (the response carries the email for that).
  const fromApp = /^Bearer\s/i.test(request.headers.get("authorization") ?? "");
  if (fromApp) {
    const session = await issueSession(auth.userId);
    // issueSession returns null when the account is banned: do not answer ok with no session.
    if (!session) return errorResponse("Account suspended", 403);
    return NextResponse.json({ ok: true, email: account.email, session });
  }
  return NextResponse.json({ ok: true, email: account.email });
}
