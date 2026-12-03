// Pure helpers that derive CSP fetch-directive sources from the storage env, so the policy is tight on any host
// without hardcoding one.

export function originOf(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

export type StorageEnv = Record<string, string | undefined> & {
  UPLOAD_S3_PUBLIC_BASE_URL?: string;
  UPLOAD_S3_ENDPOINT?: string;
};

// Unique origins of the public base URL (photo display) and the S3 endpoint (presigned PUT and signed GET).
export function storageOrigins(env: StorageEnv): string[] {
  const origins = [originOf(env.UPLOAD_S3_PUBLIC_BASE_URL), originOf(env.UPLOAD_S3_ENDPOINT)];
  return [...new Set(origins.filter((origin): origin is string => origin !== null))];
}

// Returns the non-script directives. With no valid storage origin it returns [] (the previous behaviour: images,
// connections and defaults stay unrestricted); otherwise default-src/img-src/connect-src are limited to 'self' plus
// the storage origins.
export function storageCspDirectives(env: StorageEnv): string[] {
  const origins = storageOrigins(env);
  if (origins.length === 0) return [];
  const extra = origins.join(" ");
  return [
    "default-src 'self'",
    `img-src 'self' data: blob: ${extra}`,
    `connect-src 'self' ${extra}`,
    // React style props and Next's font CSS need inline styles; default-src would otherwise block them.
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
  ];
}
