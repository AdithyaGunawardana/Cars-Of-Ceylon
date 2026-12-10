import { isModeratorRole, vehiclePermissions } from "./permissions";

describe("isModeratorRole", () => {
  it.each([
    ["USER", false],
    ["MODERATOR", true],
    ["ADMIN", true],
    [undefined, false],
    [null, false],
  ] as const)("role %s -> %s", (role, expected) => {
    expect(isModeratorRole(role)).toBe(expected);
  });
});

describe("vehiclePermissions", () => {
  it("owner can manage and cannot report their own vehicle", () => {
    expect(vehiclePermissions({ id: "u1", role: "USER" }, "u1")).toEqual({ isOwner: true, isModerator: false, canManage: true, canReport: false });
  });

  it("another regular user can only report", () => {
    expect(vehiclePermissions({ id: "u2", role: "USER" }, "u1")).toEqual({ isOwner: false, isModerator: false, canManage: false, canReport: true });
  });

  it.each(["MODERATOR", "ADMIN"] as const)("%s can manage and moderate someone else's vehicle", (role) => {
    expect(vehiclePermissions({ id: "m1", role }, "u1")).toEqual({ isOwner: false, isModerator: true, canManage: true, canReport: true });
  });

  it("a signed-out viewer has no controls", () => {
    expect(vehiclePermissions(null, "u1")).toEqual({ isOwner: false, isModerator: false, canManage: false, canReport: true });
    expect(vehiclePermissions(undefined, "u1").canManage).toBe(false);
  });
});
