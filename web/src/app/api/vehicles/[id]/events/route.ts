import { NextResponse } from "next/server";
import { apiError, validationError, parseJsonBody } from "@/lib/api-errors";
import { requireSession, resolveVehicleManager } from "@/lib/api-auth";
import { createVehicleEventRequestSchema, vehicleIdParamsSchema } from "@/lib/contracts/vehicle-contracts";
import { prisma } from "@/lib/prisma";

// Creates a timeline event for a vehicle when the caller has contribution permissions.
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const params = await context.params;
  const parsedParams = vehicleIdParamsSchema.safeParse(params);
  if (!parsedParams.success) {
    return apiError("Invalid vehicle id", 400);
  }

  const json = await parseJsonBody(request);
  const parsedBody = createVehicleEventRequestSchema.safeParse(json);
  if (!parsedBody.success) {
    return validationError("Invalid event data", parsedBody.error);
  }

  // Visibility (lib/visibility.ts): owner/moderator only (resolveVehicleManager), who can always see the vehicle.
  const access = await resolveVehicleManager(parsedParams.data.id, auth.userId);
  if (!access.ok) return access.response;
  const { vehicle, user: currentUser } = access;

  const event = await prisma.vehicleEvent.create({
    data: {
      vehicleId: vehicle.id,
      userId: currentUser.id,
      type: parsedBody.data.type,
      title: parsedBody.data.title,
      details: parsedBody.data.details,
      sourceUrl: parsedBody.data.sourceUrl,
      // Persist a real timestamp when provided; keep null when unknown.
      occurredAt: parsedBody.data.occurredAt ? new Date(parsedBody.data.occurredAt) : null,
    },
  });

  return NextResponse.json({ event }, { status: 201 });
}
