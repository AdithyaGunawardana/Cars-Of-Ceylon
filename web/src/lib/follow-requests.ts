import { prisma } from "@/lib/prisma";
import { resolveNullableReadUrl } from "@/lib/read-url";

// PENDING follow requests addressed to `userId`, newest first. Shared by GET /api/account/follow-requests and the
// /account/follow-requests page. Suspended requesters are excluded from both the items and the count.
export async function listPendingFollowRequests(userId: string, page: number, pageSize: number) {
  const where = { followeeId: userId, status: "PENDING" as const, follower: { bannedAt: null } };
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

  return { items, pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) }, pendingCount: total };
}

export async function countPendingFollowRequests(userId: string) {
  return prisma.follow.count({ where: { followeeId: userId, status: "PENDING", follower: { bannedAt: null } } });
}
