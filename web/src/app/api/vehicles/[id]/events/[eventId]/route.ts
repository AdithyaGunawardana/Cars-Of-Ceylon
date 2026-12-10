import { NextResponse } from "next/server";
import { apiError, hasPrismaCode, validationError, parseJsonBody } from "@/lib/api-errors";
import { requireSession, resolveVehicleManager } from "@/lib/api-auth";
import { updateVehicleEventRequestSchema, vehicleIdParamsSchema } from "@/lib/contracts/vehicle-contracts";
import { prisma } from "@/lib/prisma";

type RouteContext = { params: Promise<{ id: string; eventId: string }> };

// Event must belong to the vehicle in the URL, otherwise it is treated as missing.
// Visibility (lib/visibility.ts): only called after resolveVehicleManager (owner/moderator), and returns ids only.
async function findEventOfVehicle(vehicleId: string, eventId: string) {
  const event = await prisma.vehicleEvent.findUnique({
    where: { id: eventId },
    select: { id: true, vehicleId: true },
  });
  return event && event.vehicleId === vehicleId ? event : null;
}

// Allows owners, moderators, and admins to edit timeline event metadata.
export async function PATCH(request: Request, context: RouteContext) {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const params = await context.params;
  const parsedParams = vehicleIdParamsSchema.safeParse({ id: params.id });
  if (!parsedParams.success || !params.eventId) {
    return apiError("Invalid event id", 400);
  }

  const payload = await parseJsonBody(request);
  const parsedBody = updateVehicleEventRequestSchema.safeParse(payload);
  if (!parsedBody.success) {
    return validationError("Invalid event data", parsedBody.error);
  }

  const access = await resolveVehicleManager(parsedParams.data.id, auth.userId);
  if (!access.ok) return access.response;

  const event = await findEventOfVehicle(access.vehicle.id, params.eventId);
  if (!event) {
    return apiError("Event not found", 404);
  }

  const data = parsedBody.data;
  let updatedEvent;
  try {
  updatedEvent = await prisma.vehicleEvent.update({
    where: { id: params.eventId },
    data: {
      ...(data.type ? { type: data.type } : {}),
      ...(data.title ? { title: data.title } : {}),
      ...(Object.prototype.hasOwnProperty.call(data, "details") ? { details: data.details } : {}),
      ...(Object.prototype.hasOwnProperty.call(data, "occurredAt")
        ? { occurredAt: data.occurredAt ? new Date(data.occurredAt) : null }
        : {}),
      ...(Object.prototype.hasOwnProperty.call(data, "sourceUrl") ? { sourceUrl: data.sourceUrl } : {}),
    },
  });
  } catch (error) {
    // Event deleted between the lookup and the write.
    if (hasPrismaCode(error, "P2025")) return apiError("Event not found", 404);
    throw error;
  }

  return NextResponse.json({ event: updatedEvent });
}

// Allows owners, moderators, and admins to remove a timeline event.
export async function DELETE(_request: Request, context: RouteContext) {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const params = await context.params;
  const parsedParams = vehicleIdParamsSchema.safeParse({ id: params.id });
  if (!parsedParams.success || !params.eventId) {
    return apiError("Invalid event id", 400);
  }

  const access = await resolveVehicleManager(parsedParams.data.id, auth.userId);
  if (!access.ok) return access.response;

  const event = await findEventOfVehicle(access.vehicle.id, params.eventId);
  if (!event) {
    return apiError("Event not found", 404);
  }

  try {
    await prisma.vehicleEvent.delete({ where: { id: params.eventId } });
  } catch (error) {
    if (hasPrismaCode(error, "P2025")) return apiError("Event not found", 404);
    throw error;
  }
  return new NextResponse(null, { status: 204 });
}
