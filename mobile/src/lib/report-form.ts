// Mirrors createReportRequestSchema.reason in web/src/lib/contracts/report-contracts.ts: trimmed, 5-2000 characters.
export const REPORT_REASON_MIN = 5;
export const REPORT_REASON_MAX = 2000;

export function isValidReportReason(reason: string): boolean {
  const length = reason.trim().length;
  return length >= REPORT_REASON_MIN && length <= REPORT_REASON_MAX;
}
