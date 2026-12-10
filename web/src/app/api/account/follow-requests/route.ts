import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-errors";
import { requireSession } from "@/lib/api-auth";
import { followRequestsQuerySchema } from "@/lib/contracts/user-contracts";
import { followRequestListWireSchema } from "@/lib/contracts/response-schemas";
import { prisma } from "@/lib/prisma";
import { resolveNullableReadUrl } from "@/lib/read-url";

// PENDING follow requests addressed to the signed-in user, newest first. Offset pagination like the other lists
// (`page`, `pageSize` max 50, default 20) and a top-level `pendingCount` for badges. Suspended requesters are excluded
// from both the items and the count. Owner-only by construction: the target account is always the session user.
// Rate limiting: none, like the other session-gated GETs.
export async function GET(request: Request) {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const parsedQuery = followRequestsQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsedQuery.success) return apiError("Invalid query parameters", 400);
  const { page, pageSize } = parsedQuery.data;

  const where = { followeeId: auth.userId, status: "PENDING" as const, follower: { bannedAt: null } };
  const [rows, total] = await Promise.all([
    prisma.follow.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { followerId: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: { followerId: true, createdAt: true, follower: { select: { name: true, image: true, avatarKey: true } } },
    }),
    prisma.follow.count({ where }),
  ]);

  const items = await Promise.all(
    rows.map(async (row) => ({
      followerId: row.followerId,
      name: row.follower.name,
      image: await resolveNullableReadUrl(row.follower.avatarKey, row.follower.image),
      createdAt: row.createdAt.toISOString(),
    })),
  );

  return NextResponse.json(
    followRequestListWireSchema.parse({
      items,
      pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
      pendingCount: total,
    }),
  );
}
