import * as api from "./api";
import { adoptTokenPair, request } from "./api-client";

jest.mock("./api-client", () => ({
  request: jest.fn(),
  adoptTokenPair: jest.fn(),
  signInWithPassword: jest.fn(),
  signOutDevice: jest.fn(),
  refreshSession: jest.fn(),
}));

const req = request as jest.Mock;

// Response shapes follow web/src/lib/contracts/response-schemas.ts (vehicleDetailResponseWireSchema,
// reportResponseWireSchema, vehicleListWireSchema, ...). Mobile does not validate responses at runtime: api.ts hands the
// JSON through as typed data and only unwraps envelopes, so these tests pin the unwrapping and pass-through.

const pagination = { page: 1, pageSize: 10, total: 1, totalPages: 1 };

beforeEach(() => {
  req.mockReset();
  (adoptTokenPair as jest.Mock).mockReset();
});

describe("response envelopes", () => {
  it("returns list payloads (items + pagination) untouched", async () => {
    const payload = { items: [{ id: "v1", uniqueIdentifier: "A-1", _count: { photos: 0, events: 1 }, extra: "kept" }], pagination };
    req.mockResolvedValue(payload);
    await expect(api.listVehicles({})).resolves.toBe(payload);
    await expect(api.listReports({})).resolves.toBe(payload);
  });

  it("returns { vehicle } and { report } envelopes untouched", async () => {
    const vehicle = { vehicle: { id: "v1", createdBy: { id: "u1", name: null }, events: [], photos: [] } };
    req.mockResolvedValue(vehicle);
    await expect(api.getVehicle("v1")).resolves.toBe(vehicle);
    const report = { report: { id: "r1", status: "PENDING" } };
    req.mockResolvedValue(report);
    await expect(api.createReport({ vehicleId: "v1", reason: "wrong data" })).resolves.toBe(report);
  });

  it("unwraps { user } for the account calls and { items } for deleted vehicles", async () => {
    const user = { id: "u1", name: "A" };
    req.mockResolvedValue({ user });
    await expect(api.loadAccount()).resolves.toBe(user);
    await expect(api.updateAccount({ name: "A" })).resolves.toBe(user);
    const items = [{ id: "v9" }];
    req.mockResolvedValue({ items });
    await expect(api.listDeletedVehicles()).resolves.toBe(items);
  });

  it("passes void (204) responses through as undefined", async () => {
    req.mockResolvedValue(undefined);
    await expect(api.deleteVehicle("v1")).resolves.toBeUndefined();
  });

  it("adopts the fresh session returned by a password change, and only then", async () => {
    const session = { accessToken: "a" };
    req.mockResolvedValue({ ok: true, session });
    await expect(api.changePassword("old", "newpassword")).resolves.toEqual({ ok: true });
    expect(adoptTokenPair).toHaveBeenCalledWith(session);

    (adoptTokenPair as jest.Mock).mockReset();
    req.mockResolvedValue({ ok: true });
    await api.changePassword("old", "newpassword");
    expect(adoptTokenPair).not.toHaveBeenCalled();
  });
});
