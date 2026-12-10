import { followRequestsLabel, mergeFollowRequests, removeFollowRequest } from "./follow-requests";

const r = (id: string) => ({ followerId: id, name: id, image: null, createdAt: "2026-01-01T00:00:00.000Z" });

describe("follow request helpers", () => {
  it("merges pages without duplicates, keeping order", () => {
    expect(mergeFollowRequests([r("a"), r("b")], [r("b"), r("c")]).map((x) => x.followerId)).toEqual(["a", "b", "c"]);
  });
  it("removes one row", () => {
    expect(removeFollowRequest([r("a"), r("b")], "a").map((x) => x.followerId)).toEqual(["b"]);
  });
  it("labels with the pending count", () => {
    expect(followRequestsLabel(3)).toBe("Follow requests (3)");
    expect(followRequestsLabel(0)).toBe("Follow requests");
    expect(followRequestsLabel(null)).toBe("Follow requests");
  });
});
