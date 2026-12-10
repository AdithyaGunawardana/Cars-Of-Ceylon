import { logger } from "@/lib/logger";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { apiError, hasPrismaCode, validationError, parseJsonBody } from "@/lib/api-errors";
import { z } from "zod";
import { sendVerificationEmail } from "@/lib/account-emails";
import { prisma } from "@/lib/prisma";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

const registerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(128),
});

// Creates credential users with validated input and hashed passwords.
export async function POST(request: Request) {
  // Throttle by IP: slows account-creation spam and email enumeration via the 409 response.
  const limit = await rateLimit(`register:${getClientIp(request.headers)}`, 10, 60 * 60 * 1000);
  if (!limit.allowed) {
    return apiError("Too many registration attempts. Please try again later.", 429, { headers: { "Retry-After": String(limit.retryAfterSeconds) } });
  }

  const json = await parseJsonBody(request);
  // Validate early and return structured field errors for clients.
  const parsed = registerSchema.safeParse(json);

  if (!parsed.success) {
    return validationError("Invalid registration data", parsed.error);
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: parsed.data.email },
    select: { id: true },
  });

  if (existingUser) {
    return apiError("Email is already registered", 409);
  }

  // Store only a password hash; plaintext passwords never touch persistence.
  const passwordHash = await bcrypt.hash(parsed.data.password, 12);

  let user;
  try {
    user = await prisma.user.create({
      data: {
        name: parsed.data.name,
        email: parsed.data.email,
        passwordHash,
      },
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
      },
    });
  } catch (error) {
    // Lost a race with a concurrent sign-up for the same email: same 409 as the pre-check (API_CONTRACTS.md).
    if (hasPrismaCode(error, "P2002")) return apiError("Email is already registered", 409);
    throw error;
  }

  // Best effort: a mail outage must not block sign-up; the account page offers a resend.
  await Promise.resolve(sendVerificationEmail(user.email)).catch((error: unknown) => logger.error("Failed to send verification email", { error }));

  return NextResponse.json({ user }, { status: 201 });
}
