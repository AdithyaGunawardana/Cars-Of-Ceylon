import { parseJsonBody } from "@/lib/api-errors";
import { NextResponse } from "next/server";
import { z } from "zod";
import { revokeByRefreshToken } from "@/lib/mobile-tokens";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

const logoutSchema = z.object({ refreshToken: z.string().min(1).max(200) });

// Signs this device out by revoking its refresh-token family. Idempotent: unknown tokens still return 204.
export async function POST(request: Request) {
  // Same limit as refresh, with its own counter so signing out never uses up refresh attempts.
  const limit = await rateLimit(`mobile-logout:${getClientIp(request.headers)}`, 120, 15 * 60 * 1000);
  if (!limit.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } });
  }

  const parsed = logoutSchema.safeParse(await parseJsonBody(request));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid logout request" }, { status: 400 });
  }
  await revokeByRefreshToken(parsed.data.refreshToken);
  return new NextResponse(null, { status: 204 });
}
