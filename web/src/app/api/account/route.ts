import { logger } from "@/lib/logger";
import { NextResponse } from "next/server";
import { validationError, parseJsonBody } from "@/lib/api-errors";
import { errorResponse, requireSession } from "@/lib/api-auth";
import { accountResponseSchema, updateAccountSchema } from "@/lib/contracts/user-contracts";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { prisma } from "@/lib/prisma";
import { isReadUrlForKey, resolveNullableReadUrl } from "@/lib/read-url";
import { createS3Client } from "@/lib/storage";
import { getUploadStorageConfig } from "@/lib/upload-config";

const accountSelect = { id: true, name: true, email: true, image: true, profile: true, avatarKey: true, emailVerified: true, profileVisibility: true } as const;

// `image` in the response goes through the read-URL helper (signed mode); the stored value is never changed by it.
async function toAccount(user: {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  avatarKey: string | null;
  profile: unknown;
  emailVerified: Date | null;
  profileVisibility: "PUBLIC" | "PRIVATE";
}) {
  const bio = user.profile && typeof user.profile === "object" ? (user.profile as { bio?: unknown }).bio : null;
  return accountResponseSchema.parse({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      image: await resolveNullableReadUrl(user.avatarKey, user.image),
      bio: typeof bio === "string" ? bio : null,
      emailVerified: Boolean(user.emailVerified),
      profileVisibility: user.profileVisibility,
    },
  });
}

// Current user's own account details.
export async function GET() {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const user = await prisma.user.findUnique({ where: { id: auth.userId }, select: accountSelect });
  if (!user) return errorResponse("Unauthorized", 401);
  return NextResponse.json(await toAccount(user));
}

// Edit name, bio, avatar URL and account visibility (profileVisibility). Email/role are intentionally not editable here.
export async function PATCH(request: Request) {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const parsed = updateAccountSchema.safeParse(await parseJsonBody(request));
  if (!parsed.success) {
    return validationError("Invalid account data", parsed.error);
  }

  const existing = await prisma.user.findUnique({ where: { id: auth.userId }, select: accountSelect });
  if (!existing) return errorResponse("Unauthorized", 401);

  const { name, bio, profileVisibility } = parsed.data;
  // A presigned read URL echoed back from the settings form means "unchanged": store the key, never the URL.
  const image = parsed.data.image && isReadUrlForKey(parsed.data.image, existing.avatarKey) ? undefined : parsed.data.image;
  // Replacing an uploaded avatar with a link (or removing it) retires the stored object.
  const retireUploadedAvatar = image !== undefined && image !== existing.image && Boolean(existing.avatarKey);
  const currentProfile =
    existing.profile && typeof existing.profile === "object" && !Array.isArray(existing.profile)
      ? (existing.profile as Record<string, unknown>)
      : {};

  const data = {
    ...(name !== undefined ? { name } : {}),
    ...(image !== undefined ? { image: image || null, ...(retireUploadedAvatar ? { avatarKey: null } : {}) } : {}),
    ...(bio !== undefined ? { profile: { ...currentProfile, bio } } : {}),
    ...(profileVisibility !== undefined ? { profileVisibility } : {}),
  };
  // PRIVATE -> PUBLIC approves every waiting request in the same transaction, so nobody stays stuck in PENDING on a
  // public account. PUBLIC -> PRIVATE leaves existing (ACCEPTED) followers as they are.
  const opensAccount = profileVisibility === "PUBLIC" && existing.profileVisibility === "PRIVATE";
  const updated = opensAccount
    ? await prisma.$transaction(async (tx) => {
        const user = await tx.user.update({ where: { id: auth.userId }, data, select: accountSelect });
        await tx.follow.updateMany({ where: { followeeId: auth.userId, status: "PENDING" }, data: { status: "ACCEPTED" } });
        return user;
      })
    : await prisma.user.update({ where: { id: auth.userId }, data, select: accountSelect });

  if (retireUploadedAvatar && existing.avatarKey) {
    const config = getUploadStorageConfig();
    if (config) {
      await createS3Client(config)
        .send(new DeleteObjectCommand({ Bucket: config.bucket, Key: existing.avatarKey }))
        .catch((error: unknown) => logger.error("Failed to delete old avatar", { avatarKey: existing.avatarKey, error }));
    }
  }

  return NextResponse.json(await toAccount(updated));
}
