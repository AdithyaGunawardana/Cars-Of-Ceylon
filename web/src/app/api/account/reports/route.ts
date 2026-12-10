import { NextResponse } from "next/server";
import { loadAuthzUser, requireSession } from "@/lib/api-auth";
import { canViewVehicle } from "@/lib/authz";
import { listReportsQuerySchema } from "@/lib/contracts/report-contracts";
import { prisma } from "@/lib/prisma";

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
    return NextResponse.json({ error: "Invalid query parameters" }, { status: 400 });
  }
  const { status, page, pageSize } = parsedQuery.data;

  const loaded = await loadAuthzUser(auth.userId);
  if (!loaded.ok) return loaded.response;

  const where = { createdById: auth.userId, ...(status ? { status } : {}) };
  const [rows, total] = await Promise.all([
    prisma.report.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true,
        vehicleId: true,
        reason: true,
        status: true,
        createdAt: true,
        moderatedAt: true,
        vehicle: {
          select: {
            id: true,
            manufacturer: true,
            model: true,
            year: true,
            visibility: true,
            createdByUserId: true,
            deletedAt: true,
            hiddenAt: true,
          },
        },
      },
    }),
    prisma.report.count({ where }),
  ]);

  const items = rows.map((row) => {
    const { vehicle } = row;
    const visible = canViewVehicle(loaded.user, vehicle);
    return {
      id: row.id,
      vehicleId: row.vehicleId,
      vehicle: visible
        ? { id: vehicle.id, manufacturer: vehicle.manufacturer, model: vehicle.model, year: vehicle.year }
        : null,
      reason: row.reason,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      moderatedAt: row.moderatedAt ? row.moderatedAt.toISOString() : null,
    };
  });

  return NextResponse.json({ items, pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } });
}
