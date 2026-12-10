export const REPORT_PAGE_SIZE = 10;

export const REPORT_STATUS_FILTERS = [
  { value: "", label: "All" },
  { value: "PENDING", label: "Pending" },
  { value: "REVIEWING", label: "Reviewing" },
  { value: "RESOLVED", label: "Resolved" },
  { value: "REJECTED", label: "Rejected" },
] as const;

/** Reporter display name, falling back to "Unknown" when the API has no name. */
export function reporterLabel(createdBy?: { name?: string | null }): string {
  return createdBy?.name?.trim() || "Unknown";
}

export type QueueState = { status: string; page: number };

export const initialQueueState: QueueState = { status: "", page: 1 };

/** Changing the status filter always returns to page 1. */
export function changeStatus(state: QueueState, status: string): QueueState {
  return status === state.status ? state : { status, page: 1 };
}

/** Moves to another page, never below 1 and never past totalPages (at least 1). */
export function goToPage(state: QueueState, page: number, totalPages: number): QueueState {
  const next = Math.min(Math.max(1, page), Math.max(1, totalPages));
  return next === state.page ? state : { ...state, page: next };
}

export function canGoPrev(page: number): boolean {
  return page > 1;
}

export function canGoNext(page: number, totalPages: number): boolean {
  return page < totalPages;
}

/** After a status update the current page may be gone; step back to the last existing page. */
export function clampPage(page: number, totalPages: number): number {
  return Math.min(Math.max(1, page), Math.max(1, totalPages));
}
