import { resolveNullableReadUrl } from "@/lib/read-url";
import { prisma } from "@/lib/prisma";
import { contentCountSelect, listedVehicleWhere } from "@/lib/visibility";

export async function loadUserProfile(profileUserId: string, viewerUserId?: string) {
  const [user, viewer] = await Promise.all([
    prisma.user.findUnique({
      where: { id: profileUserId },
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        avatarKey: true,
        profile: true,
        bannedAt: true,
        role: true,
      },
    }),
    viewerUserId
      ? prisma.user.findUnique({
          where: { id: viewerUserId },
          select: { id: true, role: true },
        })
      : Promise.resolve(null),
  ]);

  if (!user) {
    return null;
  }

  // Email is private: only the account owner and admins may see it.
  const canSeeEmail = Boolean(viewer && (viewer.id === profileUserId || viewer.role === "ADMIN"));
  // Suspension status is moderator-only information.
  const { bannedAt, role, avatarKey, ...rest } = user;
  const isModeratorViewer = viewer?.role === "MODERATOR" || viewer?.role === "ADMIN";
  const publicUser = {
    ...rest,
    image: await resolveNullableReadUrl(avatarKey, user.image),
    email: canSeeEmail ? user.email : null,
    ...(isModeratorViewer ? { bannedAt, role } : {}),
  };

  const canSeePrivateVehicles = Boolean(
    viewer && (viewer.id === profileUserId || viewer.role === "MODERATOR" || viewer.role === "ADMIN"),
  );

  const [vehicles, followerCount, followingCount, followRecord] = await Promise.all([
    prisma.vehicle.findMany({
      // Owner and moderators see every non-deleted vehicle of the profile (their reach is unchanged). Everyone else
      // sees the listed vehicles they may see (lib/visibility.ts): none at all for a private account unless they
      // are an ACCEPTED follower.
      where: canSeePrivateVehicles
        ? { createdByUserId: profileUserId, deletedAt: null }
        : { AND: [listedVehicleWhere(viewer), { createdByUserId: profileUserId }] },
      orderBy: { createdAt: "desc" },
      include: {
        // Owner and moderators see hidden content, so they get full counts; everyone else only visible content.
        _count: contentCountSelect(canSeePrivateVehicles),
      },
    }),
    // Only ACCEPTED follows count; PENDING requests are not followers yet.
    prisma.follow.count({ where: { followeeId: profileUserId, status: "ACCEPTED" } }),
    prisma.follow.count({ where: { followerId: profileUserId, status: "ACCEPTED" } }),
    viewer && viewer.id !== profileUserId
      ? prisma.follow.findFirst({
          where: { followerId: viewer.id, followeeId: profileUserId },
          select: { status: true },
        })
      : Promise.resolve(null),
  ]);

  return {
    user: publicUser,
    stats: {
      vehicleCount: vehicles.length,
      followerCount,
      followingCount,
    },
    relationship: {
      isSelf: viewer?.id === profileUserId,
      isFollowing: followRecord?.status === "ACCEPTED",
    },
    vehicles,
  };
}
