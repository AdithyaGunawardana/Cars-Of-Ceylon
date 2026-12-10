import { NextResponse } from "next/server";
import { apiError, validationError, parseJsonBody } from "@/lib/api-errors";
import { requireSession, resolveModerator } from "@/lib/api-auth";
import { reportIdParamsSchema, updateReportStatusRequestSchema } from "@/lib/contracts/report-contracts";
import { canTransitionReport } from "@/lib/authz";
import { writeModerationLog } from "@/lib/moderation-log";
import { prisma } from "@/lib/prisma";

// Moderators/admins can transition report status and record who handled the decision.
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const auth = await requireSession();
  if (!auth.ok) return auth.response;

  const params = await context.params;
  const parsedParams = reportIdParamsSchema.safeParse(params);
  if (!parsedParams.success) {
    return apiError("Invalid report id", 400);
  }

  const payload = await parseJsonBody(request);
  const parsedBody = updateReportStatusRequestSchema.safeParse(payload);
  if (!parsedBody.success) {
    return validationError("Invalid report update", parsedBody.error);
  }

  const moderator = await resolveModerator(auth.userId);
  if (!moderator.ok) return moderator.response;
  const currentUser = moderator.user;

  // Visibility (lib/visibility.ts): moderator-only (resolveModerator above).
  const existing = await prisma.report.findUnique({
    where: { id: parsedParams.data.id },
    select: { id: true, status: true },
  });

  if (!existing) {
    return apiError("Report not found", 404);
  }

  // Enforce PENDING -> REVIEWING -> RESOLVED | REJECTED.
  if (!canTransitionReport(existing.status, parsedBody.data.status)) {
    return apiError(`Cannot move report from ${existing.status} to ${parsedBody.data.status}.`, 409);
  }

  // Compare-and-set on the old status so two moderators cannot both apply conflicting transitions.
  // The audit row commits atomically with the transition.
  const actionByStatus = { REVIEWING: "REPORT_REVIEWING", RESOLVED: "REPORT_RESOLVED", REJECTED: "REPORT_REJECTED" } as const;
  const claimed = await prisma.$transaction(async (tx) => {
    const result = await tx.report.updateMany({
      where: { id: existing.id, status: existing.status },
      data: { status: parsedBody.data.status, moderatedById: currentUser.id, moderatedAt: new Date() },
    });
    if (result.count > 0) {
      await writeModerationLog(tx, {
        actorId: currentUser.id,
        action: actionByStatus[parsedBody.data.status],
        targetType: "REPORT",
        targetId: existing.id,
        metadata: { from: existing.status, to: parsedBody.data.status },
      });
    }
    return result;
  });
  if (claimed.count === 0) {
    return apiError("Report was updated by someone else. Refresh and retry.", 409);
  }

  const report = await prisma.report.findUniqueOrThrow({
    where: { id: existing.id },
    include: {
      vehicle: {
        select: {
          id: true,
          uniqueIdentifier: true,
          manufacturer: true,
          model: true,
          year: true,
        },
      },
      createdBy: {
        select: { id: true, name: true },
      },
      moderatedBy: {
        select: { id: true, name: true },
      },
    },
  });

  return NextResponse.json({ report });
}
