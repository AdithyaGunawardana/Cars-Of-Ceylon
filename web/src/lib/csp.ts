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
  ];
}

// Style and font directives, emitted for every page. Evidence for these values is in web/README.md ("Content
// Security Policy: styles and fonts").
//  - style-src-elem: stylesheets and <style> elements must be same-origin or carry the request nonce (Next stamps the
//    nonce on the <link rel="stylesheet"> and on its own inline <style>). Development keeps 'unsafe-inline' because
//    Next's dev server injects un-nonced style tags (Next CSP guide).
//  - style-src-attr: style="" attributes stay allowed. React sets style props on the client through the CSSOM, which
//    CSP does not block, but server-rendered style="" attributes (Next's static 500 page) are parsed and would be
//    blocked. Attributes cannot run script.
//  - font-src: next/font/google self-hosts the font files under /_next/static/media, so 'self' is enough.
export function styleFontCspDirectives(nonce: string, isDev: boolean): string[] {
  return [
    `style-src-elem 'self' ${isDev ? "'unsafe-inline'" : `'nonce-${nonce}'`}`,
    "style-src-attr 'unsafe-inline'",
    "font-src 'self'",
  ];
}
