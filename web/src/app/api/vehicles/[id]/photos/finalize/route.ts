import { apiError, hasPrismaCode, parseJsonBody, validationError } from "@/lib/api-errors";
import { DeleteObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";
import { requireSession, resolveVehicleManager } from "@/lib/api-auth";
import { photoFinalizeRequestSchema, photoVehicleParamsSchema } from "@/lib/contracts/photo-contracts";
import { prisma } from "@/lib/prisma";
import { photoUploaderInclude, withUploader } from "@/lib/vehicle-queries";
import { createS3Client, isValidStorageKey } from "@/lib/storage";
import { resolveReadUrl } from "@/lib/read-url";
import { buildObjectUrl, getUploadStorageConfig, uploadRules } from "@/lib/upload-config";

// Finalizes an uploaded object by writing photo metadata to the database.
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const params = await context.params;
  const parsedParams = photoVehicleParamsSchema.safeParse(params);
  if (!parsedParams.success) {
    return apiError("Invalid vehicle id", 400);
  }

  const json = await parseJsonBody(request);
  const parsedBody = photoFinalizeRequestSchema.safeParse(json);
  if (!parsedBody.success) {
    return validationError("Invalid photo data", parsedBody.error);
  }

  // Visibility (lib/visibility.ts): owner/moderator only (resolveVehicleManager), who can always see the vehicle.
  const access = await resolveVehicleManager(parsedParams.data.id, auth.userId);
  if (!access.ok) return access.response;
  const { vehicle, user: currentUser } = access;

  const storageConfig = getUploadStorageConfig();
  if (!storageConfig) {
    return apiError("Upload storage is not configured. Set UPLOAD_S3_* environment variables.", 503);
  }

  // Only keys minted by upload-url for this vehicle and this user are accepted.
  if (!isValidStorageKey(parsedBody.data.storageKey, vehicle.id, currentUser.id)) {
    return apiError("Invalid storage key", 400);
  }

  // Verify the object really exists and still satisfies upload rules before recording it.
  const client = createS3Client(storageConfig);
  let head;
  try {
    head = await client.send(new HeadObjectCommand({ Bucket: storageConfig.bucket, Key: parsedBody.data.storageKey }));
  } catch {
    return apiError("Uploaded file not found. Upload it before finalizing.", 400);
  }

  const allowedTypes: readonly string[] = uploadRules.allowedImageTypes;
  const sizeOk = typeof head.ContentLength === "number" && head.ContentLength > 0 && head.ContentLength <= uploadRules.maxBytes;
  const typeOk = Boolean(head.ContentType && allowedTypes.includes(head.ContentType));
  if (!sizeOk || !typeOk) {
    // Remove the offending object so it cannot be served from the public bucket.
    await client
      .send(new DeleteObjectCommand({ Bucket: storageConfig.bucket, Key: parsedBody.data.storageKey }))
      .catch(() => undefined);
    return apiError("Uploaded file violates size or type rules", 400);
  }

  // Rebuild the canonical URL on the server to avoid trusting client-provided public URLs.
  const url = buildObjectUrl(parsedBody.data.storageKey, storageConfig);

  try {
    const photo = await prisma.vehiclePhoto.create({
      data: {
        vehicleId: vehicle.id,
        userId: currentUser.id,
        url,
        storageKey: parsedBody.data.storageKey,
        caption: parsedBody.data.caption,
      },
      include: photoUploaderInclude,
    });

    return NextResponse.json(
      { photo: { ...withUploader(photo), url: await resolveReadUrl(photo.storageKey, photo.url) } },
      { status: 201 },
    );
  } catch (error) {
    if (hasPrismaCode(error, "P2002")) {
      return apiError("This upload has already been finalized", 409);
    }
    throw error;
  }
}
