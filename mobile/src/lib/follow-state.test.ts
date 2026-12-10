import { followButtonFor, followStatusOf, isLocked, isPrivateProfile, statusFromMutation } from "./follow-state";

describe("followStatusOf", () => {
  it("uses followStatus when present", () => {
    expect(followStatusOf({ isSelf: false, isFollowing: false, followStatus: "PENDING" })).toBe("PENDING");
    expect(followStatusOf({ isSelf: false, isFollowing: true, followStatus: "ACCEPTED" })).toBe("ACCEPTED");
  });
  it("derives from isFollowing on old servers", () => {
    expect(followStatusOf({ isSelf: false, isFollowing: true })).toBe("ACCEPTED");
    expect(followStatusOf({ isSelf: false, isFollowing: false })).toBe("NONE");
  });
});

describe("profile flags", () => {
  it("treats missing locked as false", () => {
    expect(isLocked({})).toBe(false);
    expect(isLocked({ locked: true })).toBe(true);
  });
  it("only PRIVATE is private", () => {
    expect(isPrivateProfile("PRIVATE")).toBe(true);
    expect(isPrivateProfile("PUBLIC")).toBe(false);
    expect(isPrivateProfile(undefined)).toBe(false);
  });
});

describe("followButtonFor", () => {
  it("maps each state", () => {
    expect(followButtonFor("NONE").label).toBe("Follow");
    expect(followButtonFor("PENDING").label).toBe("Requested - tap to cancel");
    expect(followButtonFor("ACCEPTED").label).toBe("Following");
    expect(followButtonFor("NONE").variant).toBe("primary");
    expect(followButtonFor("ACCEPTED").variant).toBe("secondary");
  });
});

describe("statusFromMutation", () => {
  it("maps response status, null to NONE", () => {
    expect(statusFromMutation({ status: "PENDING" })).toBe("PENDING");
    expect(statusFromMutation({ status: "ACCEPTED" })).toBe("ACCEPTED");
    expect(statusFromMutation({ status: null })).toBe("NONE");
    expect(statusFromMutation(undefined)).toBe("NONE");
    expect(statusFromMutation({ following: true })).toBe("ACCEPTED");
    expect(statusFromMutation({ following: false })).toBe("NONE");
  });
});
