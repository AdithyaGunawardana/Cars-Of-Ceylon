import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { getAuthSession } from "@/auth";
import { apiError, validationError, parseJsonBody } from "@/lib/api-errors";
import { requireSession } from "@/lib/api-auth";
import { createVehicleRequestSchema, vehicleListQuerySchema } from "@/lib/contracts/vehicle-contracts";
import { prisma } from "@/lib/prisma";
import { listPublicVehicles } from "@/lib/vehicle-queries";
import { resolveViewer } from "@/lib/visibility";

// Lists the vehicles the caller may see (lib/visibility.ts) with filters/pagination. The session is optional:
// signed-in owners, moderators and ACCEPTED followers also get PUBLIC vehicles of private accounts.
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsed = vehicleListQuerySchema.safeParse(Object.fromEntries(searchParams));

  if (!parsed.success) {
    return apiError("Invalid query parameters", 400);
  }

  const session = await getAuthSession();
  const viewer = await resolveViewer(session?.user?.id);
  return NextResponse.json(await listPublicVehicles(parsed.data, viewer));
}

// Creates a new vehicle record for the authenticated contributor.
export async function POST(request: Request) {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const json = await parseJsonBody(request);
  const parsed = createVehicleRequestSchema.safeParse(json);

  if (!parsed.success) {
    return validationError("Invalid vehicle data", parsed.error);
  }

  try {
    const vehicle = await prisma.vehicle.create({
      data: {
        ...parsed.data,
        attributes: parsed.data.attributes ?? undefined,
        createdByUserId: auth.userId,
        events: {
          // Every new vehicle starts with a CREATED event so timeline history is never empty.
          create: {
            userId: auth.userId,
            type: "CREATED",
            title: "Vehicle entry created",
            details: "Initial vehicle record added.",
          },
        },
      },
      include: {
        createdBy: {
          select: { id: true, name: true },
        },
        _count: {
          select: { photos: true, events: true },
        },
      },
    });

    return NextResponse.json({ vehicle }, { status: 201 });
  } catch (error) {
    // Unique constraint on uniqueIdentifier / licensePlate.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return apiError("A vehicle with this unique identifier or license plate already exists.", 409);
    }
    throw error;
  }
}
