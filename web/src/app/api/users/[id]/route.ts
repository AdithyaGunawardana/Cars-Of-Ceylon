import { NextResponse } from "next/server";
import { apiError } from "@/lib/api-errors";
import { getAuthSession } from "@/auth";
import { userIdParamsSchema, userProfileResponseSchema } from "@/lib/contracts/user-contracts";
import { loadUserProfile } from "@/lib/user-profile";

// Returns a public or owner-aware user profile payload for web/mobile clients.
export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const parsedParams = userIdParamsSchema.safeParse(await context.params);
  if (!parsedParams.success) {
    return apiError("Invalid user id", 400);
  }

  const session = await getAuthSession();
  const profile = await loadUserProfile(parsedParams.data.id, session?.user?.id, session?.issuedAt);

  if (!profile) {
    return apiError("User not found", 404);
  }

  return NextResponse.json(userProfileResponseSchema.parse(profile));
}
