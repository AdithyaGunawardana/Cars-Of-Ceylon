import { Prisma } from "@prisma/client";
import { getAuthSession } from "@/auth";
import { isModerator } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { resolveNullableReadUrl } from "@/lib/read-url";
import { listedVehicleWhere, resolveViewer, type Viewer } from "@/lib/visibility";

// Shared by GET /api/users and the web people search, so both return identical results.
// The name match is backed by the GIN trigram index User_name_trgm_idx (migration user_name_trgm_index).

export const BIO_PREVIEW_LENGTH = 160;

export type UserSearchViewer = { id: string; moderator: boolean } | null;

export type UserSearchItem = {
  id: string;
  name: string | null;
  image: string | null;
  bio: string | null;
  vehicleCount: number;
  followerCount: number;
  // Moderator/admin viewers only.
  email?: string;
  banned?: true;
};

export type UserSearchParams = { q: string; page: number; pageSize: number };

// Postgres LIKE treats backslash as the escape character by default.
export function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, (char) => "\\" + char);
}

export function bioPreview(profile: unknown): string | null {
  const bio = profile && typeof profile === "object" ? (profile as { bio?: unknown }).bio : null;
  if (typeof bio !== "string") return null;
  const trimmed = bio.trim();
  if (!trimmed) return null;
  return trimmed.length > BIO_PREVIEW_LENGTH ? `${trimmed.slice(0, BIO_PREVIEW_LENGTH - 1).trimEnd()}…` : trimmed;
}

// The search viewer as a visibility viewer (lib/visibility.ts). Only the moderator flag matters for the rule.
export function toVisibilityViewer(viewer: UserSearchViewer): Viewer {
  return viewer ? { id: viewer.id, role: viewer.moderator ? "MODERATOR" : "USER" } : null;
}

// The single place that decides which vehicles count towards a person's `vehicleCount`: the vehicles this viewer
// may see in lists. A private account still appears in results, but its count is 0 unless the viewer may see them.
export function vehicleCountFilter(viewer: UserSearchViewer): Prisma.VehicleWhereInput {
  return listedVehicleWhere(toVisibilityViewer(viewer));
}

// Optional session -> viewer. Suspended accounts (and sessions signed out by a password reset) are treated like
// signed-out visitors, so a banned moderator gets no extra reach. Same rule as every other read path (resolveViewer).
export async function resolveSearchViewer(userId: string | null | undefined, issuedAt?: number): Promise<UserSearchViewer> {
  const account = await resolveViewer(userId, issuedAt);
  return account ? { id: account.id, moderator: isModerator(account) } : null;
}

export async function getSearchViewerFromSession(): Promise<UserSearchViewer> {
  const session = await getAuthSession();
  return resolveSearchViewer(session?.user?.id, session?.issuedAt);
}

type Row = {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  avatarKey: string | null;
  profile: unknown;
  bannedAt: Date | null;
};

export async function searchUsers(params: UserSearchParams, viewer: UserSearchViewer) {
  const { q, page, pageSize } = params;
  const contains = `%${escapeLike(q)}%`;
  const prefix = `${escapeLike(q)}%`;
  const moderator = Boolean(viewer?.moderator);

  // Moderators may also reach accounts by email and see suspended ones; everyone else matches names of active accounts.
  const where = moderator
    ? Prisma.sql`(u."name" ILIKE ${contains} OR u."email" ILIKE ${contains})`
    : Prisma.sql`u."name" ILIKE ${contains} AND u."bannedAt" IS NULL`;

  const [rows, totals] = await Promise.all([
    prisma.$queryRaw<Row[]>`
      SELECT u."id", u."name", u."email", u."image", u."avatarKey", u."profile", u."bannedAt"
      FROM "User" u
      WHERE ${where}
      ORDER BY (u."name" ILIKE ${prefix}) DESC, u."name" ASC, u."id" ASC
      LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
    `,
    prisma.$queryRaw<{ total: bigint }[]>`SELECT count(*) AS total FROM "User" u WHERE ${where}`,
  ]);
  const total = Number(totals[0]?.total ?? 0);

  const ids = rows.map((row) => row.id);
  const [vehicleCounts, followerCounts] = ids.length
    ? await Promise.all([
        prisma.vehicle.groupBy({
          by: ["createdByUserId"],
          where: { AND: [vehicleCountFilter(viewer), { createdByUserId: { in: ids } }] },
          _count: { _all: true },
        }),
        // Only ACCEPTED follows count as followers.
        prisma.follow.groupBy({
          by: ["followeeId"],
          where: { followeeId: { in: ids }, status: "ACCEPTED" },
          _count: { _all: true },
        }),
      ])
    : [[], []];
  const vehiclesByUser = new Map(vehicleCounts.map((row) => [row.createdByUserId, row._count._all]));
  const followersByUser = new Map(followerCounts.map((row) => [row.followeeId, row._count._all]));

  const items: UserSearchItem[] = await Promise.all(
    rows.map(async (row) => ({
      id: row.id,
      name: row.name,
      image: await resolveNullableReadUrl(row.avatarKey, row.image),
      bio: bioPreview(row.profile),
      vehicleCount: vehiclesByUser.get(row.id) ?? 0,
      followerCount: followersByUser.get(row.id) ?? 0,
      ...(moderator ? { email: row.email, ...(row.bannedAt ? { banned: true as const } : {}) } : {}),
    })),
  );

  return { items, pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } };
}
