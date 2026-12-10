import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-errors";
import { errorResponse, requireSession } from "@/lib/api-auth";
import { followRequestActionWireSchema } from "@/lib/contracts/response-schemas";
import { followerIdParamsSchema } from "@/lib/contracts/user-contracts";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";

// The signed-in user removes an ACCEPTED follower. Access to their private-account content ends immediately.
// The followee is always the session user; a non-follower (or a merely PENDING requester) is a 404.
export async function DELETE(_request: Request, context: { params: Promise<{ followerId: string }> }) {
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

  const result = await prisma.follow.deleteMany({
    where: { followerId: params.data.followerId, followeeId: auth.userId, status: "ACCEPTED" },
  });
  if (result.count === 0) return apiError("Follower not found", 404);

  return NextResponse.json(followRequestActionWireSchema.parse({ ok: true }));
}
