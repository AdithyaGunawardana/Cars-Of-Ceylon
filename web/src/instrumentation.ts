import type { Instrumentation } from "next";
import { reportError } from "@/lib/logger";

// Runs once at server start. A bad RATE_LIMIT_STORE throws here so the server fails fast with a clear message
// instead of on the first rate-limited request. Node only: the rate limiter pulls in Prisma.
export async function register() {
  if (process.env.NEXT_RUNTIME && process.env.NEXT_RUNTIME !== "nodejs") return;
  const { resolveRateLimitStoreName } = await import("@/lib/rate-limit");
  resolveRateLimitStoreName();
}

// Shape follows node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/instrumentation.md
// Request headers (cookies, Authorization) are deliberately not forwarded.
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const digest =
    typeof err === "object" && err !== null && "digest" in err ? String((err as { digest: unknown }).digest) : undefined;
  reportError(err, {
    digest,
    path: request.path.split("?")[0],
    method: request.method,
    routePath: context.routePath,
    routeType: context.routeType,
    routerKind: context.routerKind,
  });
};
