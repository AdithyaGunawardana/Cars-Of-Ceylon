import { NextResponse } from "next/server";
import { apiError, validationError } from "@/lib/api-errors";
import { userSearchQuerySchema } from "@/lib/contracts/user-contracts";
import { userSearchWireSchema } from "@/lib/contracts/response-schemas";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { getSearchViewerFromSession, searchUsers } from "@/lib/user-search";

// People search. Public read with an optional session: moderators/admins also see suspended accounts and can match by email.
export async function GET(request: Request) {
  const limit = await rateLimit(`user-search:${getClientIp(request.headers)}`, 120, 60 * 1000);
  if (!limit.allowed) {
    return apiError("Too many requests", 429, { headers: { "Retry-After": String(limit.retryAfterSeconds) } });
  }

  const { searchParams } = new URL(request.url);
  const parsed = userSearchQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!parsed.success) {
    return validationError("Invalid query parameters", parsed.error);
  }

  const viewer = await getSearchViewerFromSession();
  return NextResponse.json(userSearchWireSchema.parse(await searchUsers(parsed.data, viewer)));
}
