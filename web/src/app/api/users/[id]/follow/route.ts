import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-errors";
import { errorResponse, requireSession } from "@/lib/api-auth";
import { followMutationResponseSchema, userIdParamsSchema } from "@/lib/contracts/user-contracts";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/rate-limit";

async function resolveTargetUser(profileUserId: string) {
  return prisma.user.findUnique({
    where: { id: profileUserId },
    select: { id: true, profileVisibility: true },
  });
}

// Creates a follow edge from the signed-in viewer to another profile.
export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const limit = await rateLimit(`follow:${auth.userId}`, 60, 60 * 1000);
  if (!limit.allowed) {
    return errorResponse("Too many requests. Please try again later.", 429, {
      headers: { "Retry-After": String(limit.retryAfterSeconds) },
    });
  }

  const parsedParams = userIdParamsSchema.safeParse(await context.params);
  if (!parsedParams.success) {
    return apiError("Invalid user id", 400);
  }

  if (parsedParams.data.id === auth.userId) {
    return apiError("You cannot follow yourself.", 400);
  }

  const followerId = auth.userId;
  const followeeId = parsedParams.data.id;
  // PUBLIC account -> ACCEPTED at once. PRIVATE account -> PENDING until the owner accepts (status is set explicitly,
  // never left to the column default). An existing follow is returned unchanged (empty `update`), so repeating the
  // request never downgrades ACCEPTED to PENDING nor re-opens a request.
  // The followee row is read FOR SHARE: a concurrent visibility switch (PATCH /api/account updates that row) either
  // finishes first, and we see the new visibility, or waits for us, and its PRIVATE -> PUBLIC auto-accept then sees
  // our PENDING row. Without the lock a request could stay PENDING on an account that has just gone PUBLIC.
  const follow = await prisma.$transaction(async (tx) => {
    const [target] = await tx.$queryRaw<{ profileVisibility: "PUBLIC" | "PRIVATE" }[]>`
      SELECT "profileVisibility" FROM "User" WHERE "id" = ${followeeId} FOR SHARE`;
    if (!target) return null;
    return tx.follow.upsert({
      where: { followerId_followeeId: { followerId, followeeId } },
      create: { followerId, followeeId, status: target.profileVisibility === "PRIVATE" ? "PENDING" : "ACCEPTED" },
      update: {},
      select: { status: true },
    });
  });
  if (!follow) {
    return apiError("User not found", 404);
  }

  return NextResponse.json(
    followMutationResponseSchema.parse({ following: follow.status === "ACCEPTED", status: follow.status }),
  );
}

// Removes an ACCEPTED follow or cancels a PENDING request from the signed-in viewer to another profile.
export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const limit = await rateLimit(`follow:${auth.userId}`, 60, 60 * 1000);
  if (!limit.allowed) {
    return errorResponse("Too many requests. Please try again later.", 429, {
      headers: { "Retry-After": String(limit.retryAfterSeconds) },
    });
  }

  const parsedParams = userIdParamsSchema.safeParse(await context.params);
  if (!parsedParams.success) {
    return apiError("Invalid user id", 400);
  }

  if (parsedParams.data.id === auth.userId) {
    return apiError("You cannot unfollow yourself.", 400);
  }

  const targetUser = await resolveTargetUser(parsedParams.data.id);
  if (!targetUser) {
    return apiError("User not found", 404);
  }

  await prisma.follow.deleteMany({
    where: {
      followerId: auth.userId,
      followeeId: parsedParams.data.id,
    },
  });

  return NextResponse.json(followMutationResponseSchema.parse({ following: false, status: null }));
}
