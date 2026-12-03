import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";

export const credentialSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8),
});

export type CredentialResult =
  | { status: "ok"; user: { id: string; email: string; name: string | null; image: string | null } }
  | { status: "invalid" }
  | { status: "throttled" };

// Precomputed bcrypt hash (cost 12, same as bcrypt.hash(..., 12) in register/password routes) of a throwaway string.
// Compared against when no real hash applies so response time does not reveal which emails exist.
const DUMMY_HASH = "$2b$12$ncZJfu1tjYHVZLxsS4fXtu7NBJ8A8GsUfurN33.Ko1TgetKa0VXWC";

// Shared by the web login form and the mobile token endpoint so both draw from the same brute-force budget:
// 10 attempts / 15 min per email+IP and 30 / 15 min per IP.
export async function verifyCredentials(rawCredentials: unknown, ip: string): Promise<CredentialResult> {
  const parsed = credentialSchema.safeParse(rawCredentials);
  if (!parsed.success) return { status: "invalid" };

  const windowMs = 15 * 60 * 1000;
  if (!(await rateLimit(`login:ip:${ip}`, 30, windowMs)).allowed || !(await rateLimit(`login:${parsed.data.email}:${ip}`, 10, windowMs)).allowed) {
    return { status: "throttled" };
  }

  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  const usable = Boolean(user?.passwordHash) && !user?.bannedAt;
  const isValid = await bcrypt.compare(parsed.data.password, usable && user?.passwordHash ? user.passwordHash : DUMMY_HASH);
  if (!user || !usable || !isValid) return { status: "invalid" };

  return { status: "ok", user: { id: user.id, email: user.email, name: user.name, image: user.image } };
}
