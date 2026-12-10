import { NextResponse, type NextRequest } from "next/server";
import { storageCspDirectives, styleFontCspDirectives, type StorageEnv } from "@/lib/csp";

// Block cross-site state-changing API calls. Native mobile clients send no Origin header and pass through.
// NextAuth endpoints (callback, signin, signout, session, csrf, ...) have their own CSRF token and are excluded.
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

// Per-request nonce CSP for pages (see node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md).
// Next reads the nonce from the request's CSP header and stamps it on its own scripts; 'strict-dynamic' lets those
// scripts load the rest of the bundle. img-src/connect-src/default-src are limited to 'self' plus the origins of
// UPLOAD_S3_PUBLIC_BASE_URL and UPLOAD_S3_ENDPOINT (see lib/csp.ts); when neither is a valid URL they stay open.
// Stylesheets and <style> elements need the nonce too; style="" attributes stay allowed and fonts are same-origin
// (see styleFontCspDirectives in lib/csp.ts).
export function buildContentSecurityPolicy(
  nonce: string,
  isDev = process.env.NODE_ENV === "development",
  env: StorageEnv = process.env,
) {
  return [
    // React needs eval in development only, for server error stack reconstruction.
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...storageCspDirectives(env),
    ...styleFontCspDirectives(nonce, isDev),
  ].join("; ");
}

function createNonce() {
  return Buffer.from(crypto.randomUUID()).toString("base64");
}

function withContentSecurityPolicy(request: NextRequest) {
  const nonce = createNonce();
  const policy = buildContentSecurityPolicy(nonce);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", policy);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

function checkApiOrigin(request: NextRequest) {
  if (SAFE_METHODS.has(request.method)) {
    return NextResponse.next();
  }

  const origin = request.headers.get("origin");
  if (!origin) {
    return NextResponse.next();
  }

  const allowedHosts = new Set<string>();
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (host) allowedHosts.add(host);
  if (process.env.AUTH_URL) {
    try {
      allowedHosts.add(new URL(process.env.AUTH_URL).host);
    } catch {
      // Ignore malformed AUTH_URL; host header check above still applies.
    }
  }

  let originHost: string | null = null;
  try {
    originHost = new URL(origin).host;
  } catch {
    originHost = null;
  }

  if (!originHost || !allowedHosts.has(originHost)) {
    return NextResponse.json({ error: "Cross-origin request blocked" }, { status: 403 });
  }

  return NextResponse.next();
}

export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/api/")) {
    return checkApiOrigin(request);
  }
  return withContentSecurityPolicy(request);
}

export const config = {
  matcher: [
    // API origin check. Only NextAuth's own routes are exempt; our /api/auth/register, /password/* and /verify/*
    // endpoints are guarded.
    "/api/((?!auth/(?:callback|signin|signout|session|csrf|providers|error|_log)).*)",
    // Page CSP. Static assets and link prefetches do not need a nonce.
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
