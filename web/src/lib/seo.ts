import { prisma } from "@/lib/prisma";
import { contentCountSelect, listedVehicleWhere } from "@/lib/visibility";

// Only vehicles a signed-out visitor can see may feed public metadata (titles, descriptions, OG images, sitemap):
// PUBLIC, not hidden, not deleted, on a PUBLIC account. It uses the `createdBy` key, so combine with AND, not spread,
// when adding an owner condition.
export const publiclyIndexable = listedVehicleWhere(null);

// Event/photo counts shown to the public: moderator-hidden content is not counted.
export const visibleContentCount = contentCountSelect(false);

export async function getPublicVehicleSeo(id: string) {
  return prisma.vehicle.findFirst({
    where: { id, ...publiclyIndexable },
    select: {
      id: true,
      manufacturer: true,
      model: true,
      year: true,
      description: true,
      uniqueIdentifier: true,
      _count: visibleContentCount,
    },
  });
}

export function truncate(text: string, max: number) {
  return text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}...`;
}
