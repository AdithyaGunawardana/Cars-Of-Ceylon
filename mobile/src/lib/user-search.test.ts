import { checkUserQuery, hasMoreUsers, mergeUserPages, userCountsLabel, userDisplayName, userQueryHint, userRowAccessibilityLabel } from "./user-search";
import type { UserSearchItem } from "./types";

const u = (id: string, extra: Partial<UserSearchItem> = {}): UserSearchItem => ({ id, name: id, image: null, bio: null, vehicleCount: 0, followerCount: 0, ...extra });

describe("checkUserQuery", () => {
  it("rejects empty and 1-character input after trimming", () => {
    expect(checkUserQuery("")).toEqual({ ok: false, reason: "empty" });
    expect(checkUserQuery("   ")).toEqual({ ok: false, reason: "empty" });
    expect(checkUserQuery(" a ")).toEqual({ ok: false, reason: "short" });
  });
  it("accepts 2+ characters and trims", () => {
    expect(checkUserQuery("  an ")).toEqual({ ok: true, q: "an" });
  });
  it("cuts over-long input to 100 characters", () => {
    const result = checkUserQuery("x".repeat(150));
    expect(result.ok && result.q.length).toBe(100);
  });
  it("hints only when the query is unusable", () => {
    expect(userQueryHint("a")).toMatch(/at least 2/);
    expect(userQueryHint("")).toMatch(/Type a name/);
    expect(userQueryHint("ann")).toBe("");
  });
});

describe("row labels", () => {
  it("falls back for missing names", () => {
    expect(userDisplayName({ name: null })).toBe("Unnamed user");
    expect(userDisplayName({ name: "  " })).toBe("Unnamed user");
    expect(userDisplayName({ name: "Ann" })).toBe("Ann");
  });
  it("pluralises counts", () => {
    expect(userCountsLabel({ vehicleCount: 1, followerCount: 1 })).toBe("1 vehicle • 1 follower");
    expect(userCountsLabel({ vehicleCount: 0, followerCount: 3 })).toBe("0 vehicles • 3 followers");
  });
  it("adds Suspended to the accessibility label", () => {
    expect(userRowAccessibilityLabel(u("a", { banned: true }))).toBe("a, 0 vehicles • 0 followers, Suspended");
    expect(userRowAccessibilityLabel(u("a"))).toBe("a, 0 vehicles • 0 followers");
  });
});

describe("paging", () => {
  it("merges pages without duplicates", () => {
    expect(mergeUserPages([u("a"), u("b")], [u("b"), u("c")]).map((x) => x.id)).toEqual(["a", "b", "c"]);
  });
  it("hasMoreUsers", () => {
    expect(hasMoreUsers({ page: 1, totalPages: 2 })).toBe(true);
    expect(hasMoreUsers({ page: 2, totalPages: 2 })).toBe(false);
    expect(hasMoreUsers({ page: 1, totalPages: 0 })).toBe(false);
  });
});
