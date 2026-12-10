import { NextResponse } from "next/server";
import { apiError, parseJsonBody, validationError } from "@/lib/api-errors";
import { errorResponse, requireSession } from "@/lib/api-auth";
import { followRequestActionWireSchema } from "@/lib/contracts/response-schemas";
import { followRequestActionSchema, followerIdParamsSchema } from "@/lib/contracts/user-contracts";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";

// The signed-in user accepts or declines a PENDING request from `followerId`. The followee is always the session user,
// so nobody can act on someone else's requests; a request that does not exist (or is not PENDING) is a plain 404.
export async function PATCH(request: Request, context: { params: Promise<{ followerId: string }> }) {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const limit = await rateLimit(`follow-manage:${auth.userId}`, 60, 60 * 1000);
  if (!limit.allowed) {
    return errorResponse("Too many requests. Please try again later.", 429, {
      headers: { "Retry-After": String(limit.retryAfterSeconds) },
    });
  }

  const params = followerIdParamsSchema.safeParse(await context.params);
  if (!params.success) return apiError("Invalid user id", 400);
  const parsed = followRequestActionSchema.safeParse(await parseJsonBody(request));
  if (!parsed.success) return validationError("Invalid follow request action", parsed.error);

  const where = { followerId: params.data.followerId, followeeId: auth.userId, status: "PENDING" as const };
  // Single conditional statement: concurrent accept/decline cannot both succeed.
  const result =
    parsed.data.action === "accept"
      ? await prisma.follow.updateMany({ where, data: { status: "ACCEPTED" } })
      : await prisma.follow.deleteMany({ where });
  if (result.count === 0) return apiError("Follow request not found", 404);

  return NextResponse.json(followRequestActionWireSchema.parse({ ok: true }));
}
