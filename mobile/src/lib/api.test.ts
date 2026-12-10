import * as api from "./api";
import { request, signInWithPassword } from "./api-client";

jest.mock("./api-client", () => ({
  request: jest.fn(),
  signInWithPassword: jest.fn(),
  signOutDevice: jest.fn(),
  refreshSession: jest.fn(),
}));

const req = request as jest.Mock;

beforeEach(() => {
  req.mockReset();
  req.mockResolvedValue({});
  (signInWithPassword as jest.Mock).mockReset();
});

describe("api wrappers", () => {
  it("listOwnReports hits the account endpoint with defaults and returns the payload", async () => {
    const payload = { items: [], pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 } };
    req.mockResolvedValueOnce(payload);
    await expect(api.listOwnReports()).resolves.toBe(payload);
    expect(req).toHaveBeenCalledWith("/api/account/reports", {}, { query: { page: 1, pageSize: 20 } });
  });

  it("listOwnReports propagates a 401", async () => {
    req.mockRejectedValueOnce(Object.assign(new Error("Unauthorized"), { status: 401 }));
    await expect(api.listOwnReports()).rejects.toMatchObject({ status: 401 });
  });

  it("listVehicles defaults page and pageSize and keeps filters", async () => {
    await api.listVehicles({ q: "civic" });
    expect(req).toHaveBeenCalledWith("/api/vehicles", {}, { query: { q: "civic", page: 1, pageSize: 10 } });
    await api.listVehicles({ page: 3, pageSize: 5 });
    expect(req).toHaveBeenLastCalledWith("/api/vehicles", {}, { query: { page: 3, pageSize: 5 } });
  });

  it("searchUsers defaults page and pageSize", async () => {
    await api.searchUsers({ q: "ann" });
    expect(req).toHaveBeenCalledWith("/api/users", {}, { query: { q: "ann", page: 1, pageSize: 20 } });
    await api.searchUsers({ q: "ann", page: 2, pageSize: 5 });
    expect(req).toHaveBeenLastCalledWith("/api/users", {}, { query: { q: "ann", page: 2, pageSize: 5 } });
  });

  it("listReports and listModerationLog apply their own defaults", async () => {
    await api.listReports({ status: "OPEN" });
    expect(req).toHaveBeenLastCalledWith("/api/reports", {}, { query: { status: "OPEN", page: 1, pageSize: 10 } });
    await api.listModerationLog({ action: "BAN" });
    expect(req).toHaveBeenLastCalledWith("/api/moderation/log", {}, { query: { action: "BAN", page: 1, pageSize: 25 } });
  });

  it("loadFeed defaults to page 1 size 20", async () => {
    await api.loadFeed();
    expect(req).toHaveBeenLastCalledWith("/api/feed", {}, { query: { page: 1, pageSize: 20 } });
    await api.loadFeed(2, 5);
    expect(req).toHaveBeenLastCalledWith("/api/feed", {}, { query: { page: 2, pageSize: 5 } });
  });

  it("registerAndSignIn registers without auth then signs in", async () => {
    (signInWithPassword as jest.Mock).mockResolvedValue({ id: "u1" });
    await expect(api.registerAndSignIn("N", "n@x.com", "pw")).resolves.toEqual({ id: "u1" });
    expect(req).toHaveBeenCalledWith("/api/auth/register", { json: { name: "N", email: "n@x.com", password: "pw" } }, { auth: false });
    expect(signInWithPassword).toHaveBeenCalledWith("n@x.com", "pw");
  });

  it("requestPasswordReset is unauthenticated", async () => {
    await api.requestPasswordReset("n@x.com");
    expect(req).toHaveBeenCalledWith("/api/auth/password/forgot", { json: { email: "n@x.com" } }, { auth: false });
  });

  it.each([
    ["createVehicle", () => api.createVehicle({ uniqueIdentifier: "a", manufacturer: "m", model: "x", year: 1 }), "/api/vehicles", { json: { uniqueIdentifier: "a", manufacturer: "m", model: "x", year: 1 } }],
    ["getVehicle", () => api.getVehicle("v1"), "/api/vehicles/v1", undefined],
    ["updateVehicle", () => api.updateVehicle("v1", { visibility: "PRIVATE" }), "/api/vehicles/v1", { method: "PATCH", json: { visibility: "PRIVATE" } }],
    ["deleteVehicle", () => api.deleteVehicle("v1"), "/api/vehicles/v1", { method: "DELETE" }],
    ["restoreVehicle", () => api.restoreVehicle("v1"), "/api/vehicles/v1/restore", { method: "POST" }],
    ["createVehicleEvent", () => api.createVehicleEvent("v1", { type: "t", title: "T" }), "/api/vehicles/v1/events", { json: { type: "t", title: "T" } }],
    ["updateVehicleEvent", () => api.updateVehicleEvent("v1", "e1", { title: "N" }), "/api/vehicles/v1/events/e1", { method: "PATCH", json: { title: "N" } }],
    ["deleteVehicleEvent", () => api.deleteVehicleEvent("v1", "e1"), "/api/vehicles/v1/events/e1", { method: "DELETE" }],
    ["requestPhotoUpload", () => api.requestPhotoUpload("v1", { fileName: "a", fileType: "image/png", fileSize: 1 }), "/api/vehicles/v1/photos/upload-url", { json: { fileName: "a", fileType: "image/png", fileSize: 1 } }],
    ["finalizePhoto", () => api.finalizePhoto("v1", { storageKey: "k" }), "/api/vehicles/v1/photos/finalize", { json: { storageKey: "k" } }],
    ["updatePhotoCaption", () => api.updatePhotoCaption("v1", "p1", null), "/api/vehicles/v1/photos/p1", { method: "PATCH", json: { caption: null } }],
    ["deletePhoto", () => api.deletePhoto("v1", "p1"), "/api/vehicles/v1/photos/p1", { method: "DELETE" }],
    ["createReport", () => api.createReport({ vehicleId: "v1", reason: "r" }), "/api/reports", { json: { vehicleId: "v1", reason: "r" } }],
    ["updateReportStatus", () => api.updateReportStatus("r1", "RESOLVED"), "/api/reports/r1", { method: "PATCH", json: { status: "RESOLVED" } }],
    ["loadProfile", () => api.loadProfile("u1"), "/api/users/u1", undefined],
    ["followUser", () => api.followUser("u1"), "/api/users/u1/follow", { method: "POST" }],
    ["unfollowUser", () => api.unfollowUser("u1"), "/api/users/u1/follow", { method: "DELETE" }],
    ["respondToFollowRequest", () => api.respondToFollowRequest("u9", "accept"), "/api/account/follow-requests/u9", { method: "PATCH", json: { action: "accept" } }],
    ["removeFollower", () => api.removeFollower("u9"), "/api/account/followers/u9", { method: "DELETE" }],
    ["changePassword", () => api.changePassword("a", "b"), "/api/account/password", { json: { currentPassword: "a", newPassword: "b" } }],
    ["requestAvatarUpload", () => api.requestAvatarUpload({ fileType: "image/png", fileSize: 1 }), "/api/account/avatar/upload-url", { json: { fileType: "image/png", fileSize: 1 } }],
    ["finalizeAvatar", () => api.finalizeAvatar("k"), "/api/account/avatar/finalize", { json: { storageKey: "k" } }],
    ["sendVerificationEmail", () => api.sendVerificationEmail(), "/api/auth/verify/send", { method: "POST" }],
    ["hideContent", () => api.hideContent({ targetType: "VEHICLE", targetId: "v1", hidden: true, reason: "r" }), "/api/moderation/content", { json: { targetType: "VEHICLE", targetId: "v1", hidden: true, reason: "r" } }],
    ["banUser", () => api.banUser("u1", { banned: true }), "/api/moderation/users/u1", { method: "PATCH", json: { banned: true } }],
  ])("%s calls the right path and options", async (_name, call, path, init) => {
    await call();
    if (init === undefined) expect(req).toHaveBeenCalledWith(path);
    else expect(req).toHaveBeenCalledWith(path, init);
  });

  it("loadAccount and listDeletedVehicles unwrap the response", async () => {
    req.mockResolvedValueOnce({ user: { id: "u1" } });
    await expect(api.loadAccount()).resolves.toEqual({ id: "u1" });
    expect(req).toHaveBeenLastCalledWith("/api/account");
    req.mockResolvedValueOnce({ items: [{ id: "d1" }] });
    await expect(api.listDeletedVehicles()).resolves.toEqual([{ id: "d1" }]);
    expect(req).toHaveBeenLastCalledWith("/api/account/deleted-vehicles");
  });

  it("updateAccount PATCHes and unwraps the user", async () => {
    req.mockResolvedValueOnce({ user: { id: "u1", name: "N" } });
    await expect(api.updateAccount({ name: "N" })).resolves.toEqual({ id: "u1", name: "N" });
    expect(req).toHaveBeenCalledWith("/api/account", { method: "PATCH", json: { name: "N" } });
  });

  it("listFollowRequests passes page and pageSize with defaults", async () => {
    await api.listFollowRequests();
    expect(req).toHaveBeenLastCalledWith("/api/account/follow-requests", {}, { query: { page: 1, pageSize: 20 } });
    await api.listFollowRequests({ page: 3, pageSize: 5 });
    expect(req).toHaveBeenLastCalledWith("/api/account/follow-requests", {}, { query: { page: 3, pageSize: 5 } });
  });

  it("updateAccount carries profileVisibility", async () => {
    req.mockResolvedValueOnce({ user: { id: "u1", profileVisibility: "PRIVATE" } });
    await expect(api.updateAccount({ profileVisibility: "PRIVATE" })).resolves.toEqual({ id: "u1", profileVisibility: "PRIVATE" });
    expect(req).toHaveBeenLastCalledWith("/api/account", { method: "PATCH", json: { profileVisibility: "PRIVATE" } });
  });
});
