import { resolveNullableReadUrl } from "@/lib/read-url";
import { prisma } from "@/lib/prisma";
import { contentCountSelect, listedVehicleWhere, resolveViewer } from "@/lib/visibility";

// `viewerIssuedAt` is the viewer's session issue time (Session.issuedAt): a suspended viewer or a session signed out by a
// password reset reads the profile like a signed-out visitor (lib/visibility.ts resolveViewer).
export async function loadUserProfile(profileUserId: string, viewerUserId?: string, viewerIssuedAt?: number) {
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
        profileVisibility: true,
      },
    }),
    resolveViewer(viewerUserId, viewerIssuedAt),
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

  // Follow state first: it decides whether a PRIVATE account is locked for this viewer.
  const followRecord =
    viewer && viewer.id !== profileUserId
      ? await prisma.follow.findFirst({
          where: { followerId: viewer.id, followeeId: profileUserId },
          select: { status: true },
        })
      : null;
  const followStatus = followRecord?.status ?? "NONE";
  // Locked = PRIVATE account and the viewer is not the owner, a moderator/admin or an ACCEPTED follower.
  const locked = user.profileVisibility === "PRIVATE" && !canSeePrivateVehicles && followStatus !== "ACCEPTED";

  const [vehicles, followerCount, followingCount] = await Promise.all([
    // A locked profile never queries vehicles: it returns none and stats.vehicleCount is 0.
    locked
      ? Promise.resolve([])
      : prisma.vehicle.findMany({
          // Owner and moderators see every non-deleted vehicle of the profile (their reach is unchanged). Everyone
          // else sees the listed vehicles they may see (lib/visibility.ts).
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
      isFollowing: followStatus === "ACCEPTED",
      followStatus,
    },
    locked,
    vehicles,
  };
}
