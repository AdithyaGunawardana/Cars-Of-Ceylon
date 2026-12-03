import { GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createS3Client } from "@/lib/storage";
import { getUploadStorageConfig } from "@/lib/upload-config";

// The single place that decides how a stored object is exposed to readers (API responses, pages, mobile).
//   public (default): the URL stored in the database, built by buildObjectUrl when the object was finalized.
//   signed: a short-lived presigned GET URL, so the bucket itself can stay private.
export type ReadMode = "public" | "signed";

const DEFAULT_TTL_SECONDS = 3600;
const MIN_TTL_SECONDS = 60;
const MAX_TTL_SECONDS = 7 * 24 * 60 * 60; // SigV4 presigned URLs cannot outlive 7 days.

export function getReadUrlConfig(env: Record<string, string | undefined> = process.env): { mode: ReadMode; ttlSeconds: number } {
  const mode: ReadMode = env.UPLOAD_S3_READ_MODE?.trim().toLowerCase() === "signed" ? "signed" : "public";
  const raw = Number.parseInt(env.UPLOAD_S3_READ_URL_TTL_SECONDS ?? "", 10);
  const ttlSeconds = Number.isFinite(raw) ? Math.min(Math.max(raw, MIN_TTL_SECONDS), MAX_TTL_SECONDS) : DEFAULT_TTL_SECONDS;
  return { mode, ttlSeconds };
}

let cachedClient: { signature: string; client: ReturnType<typeof createS3Client> } | null = null;

function clientFor(config: NonNullable<ReturnType<typeof getUploadStorageConfig>>) {
  const signature = [config.endpoint, config.region, config.accessKeyId, config.secretAccessKey].join("|");
  if (cachedClient?.signature !== signature) {
    cachedClient = { signature, client: createS3Client(config) };
  }
  return cachedClient.client;
}

// Returns the URL a reader should use for an uploaded object.
// - storageKey is null for values that are not our uploads (for example an externally hosted avatar): returned as is.
// - In signed mode the signing time is snapped to half-TTL windows, so repeated requests inside a window yield the
//   same URL (browser caching keeps working) and a returned URL stays valid for at least half the TTL.
export async function resolveReadUrl(
  storageKey: string | null | undefined,
  storedUrl: string,
  options: { now?: Date; env?: Record<string, string | undefined> } = {},
): Promise<string> {
  const { mode, ttlSeconds } = getReadUrlConfig(options.env);
  if (mode === "public" || !storageKey) return storedUrl;

  const config = getUploadStorageConfig();
  if (!config) return storedUrl;

  const windowMs = (ttlSeconds / 2) * 1000;
  const nowMs = (options.now ?? new Date()).getTime();
  const signingDate = new Date(Math.floor(nowMs / windowMs) * windowMs);

  return getSignedUrl(clientFor(config), new GetObjectCommand({ Bucket: config.bucket, Key: storageKey }), {
    expiresIn: ttlSeconds,
    signingDate,
  });
}

export async function resolveNullableReadUrl(storageKey: string | null | undefined, storedUrl: string | null) {
  return storedUrl ? resolveReadUrl(storageKey, storedUrl) : null;
}

// True when `value` is a URL (public or presigned) that points at the uploaded avatar object `avatarKey`.
// Clients that echo back the avatar URL they were shown (the settings form does) would otherwise send a signed
// URL to PATCH /api/account; callers use this to treat it as "unchanged" so the signed URL is never stored and
// the uploaded avatar is not retired. Only the path is compared: keys are scoped to the user and unguessable.
export function isReadUrlForKey(value: string, avatarKey: string | null | undefined): boolean {
  if (!avatarKey) return false;
  try {
    const path = decodeURIComponent(new URL(value).pathname);
    return path === `/${avatarKey}` || path.endsWith(`/${avatarKey}`);
  } catch {
    return false;
  }
}

// Rewrites the url of photo rows (anything with storageKey + url) for the current read mode.
export async function withReadUrls<T extends { storageKey: string; url: string }>(photos: T[]): Promise<T[]> {
  return Promise.all(photos.map(async (photo) => ({ ...photo, url: await resolveReadUrl(photo.storageKey, photo.url) })));
}
