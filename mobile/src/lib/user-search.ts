import type { UserSearchItem } from "./types";

// Mirrors USER_SEARCH_MIN_QUERY / USER_SEARCH_MAX_QUERY in web/src/lib/contracts/user-contracts.ts (drift-guarded by contract-parity.test.ts).
export const USER_SEARCH_MIN_QUERY = 2;
export const USER_SEARCH_MAX_QUERY = 100;
export const USER_SEARCH_PAGE_SIZE = 20;

export type UserQueryCheck = { ok: true; q: string } | { ok: false; reason: "empty" | "short" };

/** Trims like the API does and checks the length rules. Over-long input is cut to the maximum instead of failing. */
export function checkUserQuery(raw: string): UserQueryCheck {
  const q = raw.trim().slice(0, USER_SEARCH_MAX_QUERY).trim();
  if (q.length === 0) return { ok: false, reason: "empty" };
  if (q.length < USER_SEARCH_MIN_QUERY) return { ok: false, reason: "short" };
  return { ok: true, q };
}

export function userQueryHint(raw: string): string {
  const check = checkUserQuery(raw);
  if (check.ok) return "";
  return check.reason === "empty" ? "Type a name to search people." : `Type at least ${USER_SEARCH_MIN_QUERY} characters to search people.`;
}

export function userDisplayName(user: Pick<UserSearchItem, "name">): string {
  return user.name?.trim() || "Unnamed user";
}

export function userCountsLabel(user: Pick<UserSearchItem, "vehicleCount" | "followerCount">): string {
  const cars = `${user.vehicleCount} ${user.vehicleCount === 1 ? "vehicle" : "vehicles"}`;
  const followers = `${user.followerCount} ${user.followerCount === 1 ? "follower" : "followers"}`;
  return `${cars} • ${followers}`;
}

export function userRowAccessibilityLabel(user: UserSearchItem): string {
  const parts = [userDisplayName(user), userCountsLabel(user)];
  if (user.banned) parts.push("Suspended");
  return parts.join(", ");
}

/** Appends a "Load more" page, dropping ids already shown (results can shift between requests). */
export function mergeUserPages(existing: UserSearchItem[], incoming: UserSearchItem[]): UserSearchItem[] {
  const seen = new Set(existing.map((u) => u.id));
  return [...existing, ...incoming.filter((u) => !seen.has(u.id))];
}

export function hasMoreUsers(pagination: { page: number; totalPages: number }): boolean {
  return pagination.page < pagination.totalPages;
}
