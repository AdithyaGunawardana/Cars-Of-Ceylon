import { apiError, hasPrismaCode, parseJsonBody, validationError } from "@/lib/api-errors";
import { logger } from "@/lib/logger";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";
import { requireSession, resolveVehicleManager } from "@/lib/api-auth";
import { photoIdParamsSchema, updatePhotoRequestSchema } from "@/lib/contracts/photo-contracts";
import { prisma } from "@/lib/prisma";
import { photoUploaderInclude, withUploader } from "@/lib/vehicle-queries";
import { createS3Client } from "@/lib/storage";
import { getUploadStorageConfig } from "@/lib/upload-config";

type RouteContext = { params: Promise<{ id: string; photoId: string }> };

// Shared lookup: signed-in user + photo scoped to the vehicle in the URL + manage permission.
async function authorize(context: RouteContext) {
  const auth = await requireSession();
  if (!auth.ok) return { error: auth.response };

  const parsedParams = photoIdParamsSchema.safeParse(await context.params);
  if (!parsedParams.success) {
    return { error: apiError("Invalid photo id", 400) };
  }

  // Visibility (lib/visibility.ts): manager-only (resolveVehicleManager below); returns no photo data before that check.
  const photo = await prisma.vehiclePhoto.findUnique({
    where: { id: parsedParams.data.photoId },
    select: { id: true, vehicleId: true, storageKey: true },
  });

  // Photo must belong to the vehicle in the URL, otherwise treat as missing.
  if (!photo || photo.vehicleId !== parsedParams.data.id) {
    return { error: apiError("Photo not found", 404) };
  }

  const access = await resolveVehicleManager(photo.vehicleId, auth.userId);
  // A vehicle the caller may not see reads as "not found" (404); answer exactly like a missing photo.
  if (!access.ok && access.response.status === 404) {
    return { error: apiError("Photo not found", 404) };
  }
  if (!access.ok) return { error: access.response };

  return { photo };
}

// Edit a photo caption (owner/moderator/admin).
export async function PATCH(request: Request, context: RouteContext) {
  const auth = await authorize(context);
  if (auth.error) return auth.error;

  const payload = await parseJsonBody(request);
  const parsedBody = updatePhotoRequestSchema.safeParse(payload);
  if (!parsedBody.success) {
    return validationError("Invalid photo data", parsedBody.error);
  }

  try {
    const photo = await prisma.vehiclePhoto.update({
      where: { id: auth.photo.id },
      data: { caption: parsedBody.data.caption || null },
      include: photoUploaderInclude,
    });
    return NextResponse.json({ photo: withUploader(photo) });
  } catch (error) {
    // Photo deleted between the lookup and the write.
    if (hasPrismaCode(error, "P2025")) return apiError("Photo not found", 404);
    throw error;
  }
}

// Delete a photo record and, best-effort, its stored object (owner/moderator/admin).
export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await authorize(context);
  if (auth.error) return auth.error;

  try {
    await prisma.vehiclePhoto.delete({ where: { id: auth.photo.id } });
  } catch (error) {
    // Already deleted by a concurrent request.
    if (hasPrismaCode(error, "P2025")) return apiError("Photo not found", 404);
    throw error;
  }

  // The DB row is the source of truth; a failed object delete only leaves an orphan to clean up later.
  const storageConfig = getUploadStorageConfig();
  if (storageConfig) {
    await createS3Client(storageConfig)
      .send(new DeleteObjectCommand({ Bucket: storageConfig.bucket, Key: auth.photo.storageKey }))
      .catch((error: unknown) => logger.error("Failed to delete photo object", { storageKey: auth.photo.storageKey, error }));
  }

  return new NextResponse(null, { status: 204 });
}
