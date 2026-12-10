import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-errors";
import { requireSession } from "@/lib/api-auth";
import { followRequestsQuerySchema } from "@/lib/contracts/user-contracts";
import { followRequestListWireSchema } from "@/lib/contracts/response-schemas";
import { listPendingFollowRequests } from "@/lib/follow-requests";

// PENDING follow requests addressed to the signed-in user, newest first. Offset pagination like the other lists
// (`page`, `pageSize` max 50, default 20) and a top-level `pendingCount` for badges. Suspended requesters are excluded
// from both the items and the count. Owner-only by construction: the target account is always the session user.
// Rate limiting: none, like the other session-gated GETs.
export async function GET(request: Request) {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const parsedQuery = followRequestsQuerySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!parsedQuery.success) return apiError("Invalid query parameters", 400);
  const { page, pageSize } = parsedQuery.data;

  const result = await listPendingFollowRequests(auth.userId, page, pageSize);

  return NextResponse.json(followRequestListWireSchema.parse(result));
}
