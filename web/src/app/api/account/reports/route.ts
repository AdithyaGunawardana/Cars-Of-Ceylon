import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-errors";
import { loadAuthzUser, requireSession } from "@/lib/api-auth";
import { listOwnReports } from "@/lib/account-reports";
import { listReportsQuerySchema } from "@/lib/contracts/report-contracts";

// The signed-in user's own reports, newest first. Offset pagination (`page`, `pageSize` max 50, default 20, response
// `{ items, pagination }`) matches GET /api/reports and GET /api/vehicles. `status` may filter.
//
// Privacy rules: the moderator who handled a report is never exposed (no moderatedById / moderatedBy), only
// `moderatedAt`. `vehicle` is a minimal summary (id, manufacturer, model, year), or null when the caller can no
// longer view the vehicle (soft-deleted or hidden by moderation, or otherwise not visible to them).
// Rate limiting: none, like the other session-gated GETs (account/deleted-vehicles, feed).
export async function GET(request: Request) {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const parsedQuery = listReportsQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!parsedQuery.success) {
    return apiError("Invalid query parameters", 400);
  }
  const { status, page, pageSize } = parsedQuery.data;

  const loaded = await loadAuthzUser(auth.userId);
  if (!loaded.ok) return loaded.response;

  const { items, total } = await listOwnReports(loaded.user, auth.userId, { status, page, pageSize });

  return NextResponse.json({ items, pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } });
}
