import type { Instrumentation } from "next";
import { reportError } from "@/lib/logger";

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
