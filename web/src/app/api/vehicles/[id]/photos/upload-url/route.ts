import { randomUUID } from "crypto";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { NextResponse } from "next/server";
import { apiError, validationError, parseJsonBody } from "@/lib/api-errors";
import { requireSession, resolveVehicleManager } from "@/lib/api-auth";
import { photoUploadUrlRequestSchema, photoVehicleParamsSchema } from "@/lib/contracts/photo-contracts";
import { resolveReadUrl } from "@/lib/read-url";
import { buildStorageKeyPrefix, createS3Client, extensionByMimeType } from "@/lib/storage";
import { buildObjectUrl, getUploadStorageConfig, uploadRules } from "@/lib/upload-config";

// Issues a short-lived signed URL so clients can upload directly to object storage.
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const params = await context.params;
  const parsedParams = photoVehicleParamsSchema.safeParse(params);
  if (!parsedParams.success) {
    return apiError("Invalid vehicle id", 400);
  }

  const payload = await parseJsonBody(request);
  const parsedBody = photoUploadUrlRequestSchema.safeParse(payload);
  if (!parsedBody.success) {
    return validationError("Invalid upload request", parsedBody.error);
  }

  // Enforce server-side limits so clients cannot bypass UI-side checks.
  if (!uploadRules.allowedImageTypes.includes(parsedBody.data.fileType as (typeof uploadRules.allowedImageTypes)[number])) {
    return apiError("Unsupported file type", 400);
  }

  if (parsedBody.data.fileSize > uploadRules.maxBytes) {
    return apiError(`File too large. Max is ${uploadRules.maxBytes} bytes.`, 400);
  }

  // Visibility (lib/visibility.ts): owner/moderator only (resolveVehicleManager), who can always see the vehicle.
  const access = await resolveVehicleManager(parsedParams.data.id, auth.userId);
  if (!access.ok) return access.response;
  const { vehicle, user: currentUser } = access;

  const storageConfig = getUploadStorageConfig();
  if (!storageConfig) {
    return apiError("Upload storage is not configured. Set UPLOAD_S3_* environment variables.", 503);
  }

  // Extension comes from the validated MIME type; the client filename is never used in the key.
  const extension = extensionByMimeType[parsedBody.data.fileType];

  // Key is scoped to vehicle + uploader so finalize can verify the caller requested this upload.
  const storageKey = `${buildStorageKeyPrefix(vehicle.id, currentUser.id)}${Date.now()}-${randomUUID()}.${extension}`;

  const client = createS3Client(storageConfig);

  // ContentLength + ContentType are signed, so storage rejects bodies that differ from what was validated here.
  const command = new PutObjectCommand({
    Bucket: storageConfig.bucket,
    Key: storageKey,
    ContentType: parsedBody.data.fileType,
    ContentLength: parsedBody.data.fileSize,
  });

  // Short-lived URL keeps direct uploads secure while avoiding proxying binary data through Next.js.
  const uploadUrl = await getSignedUrl(client, command, {
    expiresIn: 300,
    signableHeaders: new Set(["content-type"]),
  });
  // In signed mode the plain public URL is not readable; return a presigned read URL instead (informational only).
  const publicUrl = await resolveReadUrl(storageKey, buildObjectUrl(storageKey, storageConfig));

  return NextResponse.json({
    uploadUrl,
    storageKey,
    publicUrl,
    expiresInSeconds: 300,
    maxBytes: uploadRules.maxBytes,
  });
}
