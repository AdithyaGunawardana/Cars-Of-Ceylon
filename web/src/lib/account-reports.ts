import type { AuthzUser } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { canViewVehicleWith, loadAccountAccess } from "@/lib/visibility";

type ReportStatus = NonNullable<Parameters<typeof prisma.report.count>[0]>["where"] extends infer W
  ? W extends { status?: infer S }
    ? S
    : never
  : never;

// Shared by GET /api/account/reports and the account page. The moderator who handled a report is never exposed, and
// `vehicle` is null when the caller can no longer view it.
export async function listOwnReports(
  user: AuthzUser,
  userId: string,
  opts: { status?: ReportStatus; page: number; pageSize: number },
) {
  const { status, page, pageSize } = opts;
  const where = { createdById: userId, ...(status ? { status } : {}) };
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

  // Same rule as the vehicle detail page, so a report never reveals a vehicle the reporter can no longer open.
  const access = await loadAccountAccess(user, rows.map((row) => row.vehicle.createdByUserId));
  const items = rows.map((row) => {
    const { vehicle } = row;
    const visible = canViewVehicleWith(user, vehicle, access.get(vehicle.createdByUserId)!);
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
  return { items, total };
}
