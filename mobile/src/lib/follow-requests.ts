import type { FollowRequest } from "./types";

export const FOLLOW_REQUESTS_PAGE_SIZE = 20;

/** Appends a loaded page, dropping rows already shown (a page can overlap after rows were removed). */
export function mergeFollowRequests(existing: FollowRequest[], incoming: FollowRequest[]): FollowRequest[] {
  const seen = new Set(existing.map((item) => item.followerId));
  return [...existing, ...incoming.filter((item) => !seen.has(item.followerId))];
}

export function removeFollowRequest(items: FollowRequest[], followerId: string): FollowRequest[] {
  return items.filter((item) => item.followerId !== followerId);
}

/** "Follow requests" or "Follow requests (3)". */
export function followRequestsLabel(pendingCount: number | null | undefined): string {
  return pendingCount && pendingCount > 0 ? `Follow requests (${pendingCount})` : "Follow requests";
}
