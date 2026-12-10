import { NextResponse } from "next/server";
import { apiError, parseJsonBody } from "@/lib/api-errors";
import { z } from "zod";
import { verifyCredentials } from "@/lib/credentials";
import { issueSession } from "@/lib/mobile-tokens";
import { getClientIp } from "@/lib/rate-limit";

const loginSchema = z.object({
  email: z.string(),
  password: z.string(),
  deviceName: z.string().trim().max(80).optional(),
});

// Mobile sign-in: exchange email + password for a short-lived access token and a rotating refresh token.
export async function POST(request: Request) {
  const json = await parseJsonBody(request);
  const parsed = loginSchema.safeParse(json);
  if (!parsed.success) {
    return apiError("Invalid login data", 400);
  }

  const result = await verifyCredentials(parsed.data, getClientIp(request.headers));
  if (result.status === "throttled") {
    return apiError("Too many sign-in attempts. Please try again later.", 429, { headers: { "Retry-After": "900" } });
  }
  if (result.status !== "ok") {
    return apiError("Invalid email or password", 401);
  }

  const pair = await issueSession(result.user.id, parsed.data.deviceName);
  if (!pair) {
    return apiError("Invalid email or password", 401);
  }
  return NextResponse.json(pair, { headers: { "Cache-Control": "no-store" } });
}
