import * as api from "./api";
import { ApiError, resetApiClientState, signInWithPassword } from "./api-client";
import type { StoredAuth } from "./token-store";

// Flow tests against a fake in-memory server behind a mocked fetch. They run the real api.ts and api-client.ts
// (token refresh, auth headers, error mapping); only the network and the keychain are replaced.
// These are mocked-API tests, not device or real-API integration tests.

let mockStored: StoredAuth | null = null;
jest.mock("./token-store", () => ({
  loadStoredAuth: jest.fn(async () => mockStored),
  saveStoredAuth: jest.fn(async (auth: StoredAuth) => {
    mockStored = auth;
  }),
  clearStoredAuth: jest.fn(async () => {
    mockStored = null;
  }),
}));
jest.mock("expo-device", () => ({ manufacturer: "Samsung", modelName: "SM-S911B" }));

type Role = "USER" | "MODERATOR";
const USERS: Record<string, { id: string; role: Role }> = {
  "owner@x.com": { id: "owner", role: "USER" },
  "other@x.com": { id: "other", role: "USER" },
  "mod@x.com": { id: "mod", role: "MODERATOR" },
};

type Vehicle = { id: string; createdBy: string };
type Report = { id: string; status: string };

let vehicles: Vehicle[];
let reports: Report[];
let tokenOwner: Record<string, string>;
let seq: number;

function res(status: number, body?: unknown) {
  return { ok: status >= 200 && status < 300, status, json: async () => body ?? null } as Response;
}

function login(email: string) {
  const u = USERS[email]!;
  const n = ++seq;
  tokenOwner[`access-${n}`] = u.id;
  tokenOwner[`refresh-${n}`] = u.id;
  return {
    accessToken: `access-${n}`,
    accessTokenExpiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    refreshToken: `refresh-${n}`,
    refreshTokenExpiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
    user: { id: u.id, name: u.id, email, image: null, role: u.role },
  };
}

function fakeServer(url: string, init: RequestInit) {
  const path = new URL(url).pathname;
  const method = init.method ?? "GET";
  const body = init.body ? JSON.parse(String(init.body)) : {};
  const headers = (init.headers ?? {}) as Record<string, string>;
  if (path === "/api/mobile/auth/login") return res(200, login(body.email));
  if (path === "/api/mobile/auth/refresh") {
    const id = tokenOwner[body.refreshToken];
    if (!id) return res(401, { error: "Invalid refresh token." });
    const email = Object.keys(USERS).find((e) => USERS[e]!.id === id)!;
    return res(200, login(email));
  }
  const actor = tokenOwner[(headers.Authorization ?? "").replace("Bearer ", "")];
  if (!actor) return res(401, { error: "Unauthorized" });
  const role = Object.values(USERS).find((u) => u.id === actor)!.role;

  if (path === "/api/vehicles" && method === "POST") {
    const v = { id: `v${vehicles.length + 1}`, createdBy: actor };
    vehicles.push(v);
    return res(201, { vehicle: v });
  }
  const vm = /^\/api\/vehicles\/([^/]+)$/.exec(path);
  if (vm) {
    const v = vehicles.find((x) => x.id === vm[1]);
    if (!v) return res(404, { error: "Vehicle not found." });
    if (method === "GET") return res(200, { vehicle: v });
    if (v.createdBy !== actor && role === "USER") return res(403, { error: "You can only change your own vehicles." });
    if (method === "DELETE") {
      vehicles = vehicles.filter((x) => x.id !== v.id);
      return res(204);
    }
  }
  if (path === "/api/reports" && method === "POST") {
    const r = { id: `r${reports.length + 1}`, status: "OPEN" };
    reports.push(r);
    return res(201, { report: r });
  }
  if (path === "/api/reports" && method === "GET") {
    if (role === "USER") return res(403, { error: "Moderator access required." });
    const status = new URL(url).searchParams.get("status");
    const items = reports.filter((r) => !status || r.status === status);
    return res(200, { items, pagination: { page: 1, pageSize: 10, total: items.length } });
  }
  const rm = /^\/api\/reports\/([^/]+)$/.exec(path);
  if (rm && method === "PATCH") {
    if (role === "USER") return res(403, { error: "Moderator access required." });
    const r = reports.find((x) => x.id === rm[1])!;
    r.status = body.status;
    return res(200, { report: r });
  }
  return res(404, { error: "Not found" });
}

beforeEach(() => {
  mockStored = null;
  vehicles = [];
  reports = [];
  tokenOwner = {};
  seq = 0;
  resetApiClientState();
  globalThis.fetch = jest.fn(async (url: unknown, init?: RequestInit) => fakeServer(String(url), init ?? {})) as unknown as typeof fetch;
});

const VEHICLE_INPUT = { uniqueIdentifier: "VIN1", manufacturer: "Toyota", model: "Aqua", year: 2015 };

describe("mobile flows with a mocked API", () => {
  it("vehicle flow: create, view, delete (then it is gone)", async () => {
    await signInWithPassword("owner@x.com", "pw");
    const { vehicle } = await api.createVehicle(VEHICLE_INPUT);
    await expect(api.getVehicle(vehicle.id)).resolves.toEqual({ vehicle: { id: vehicle.id, createdBy: "owner" } });
    await expect(api.deleteVehicle(vehicle.id)).resolves.toBeUndefined();
    await expect(api.getVehicle(vehicle.id)).rejects.toMatchObject({ status: 404, message: "Vehicle not found." });
  });

  it("report flow: user files a report, moderator lists the queue and updates its status", async () => {
    await signInWithPassword("other@x.com", "pw");
    const { report } = await api.createReport({ vehicleId: "v1", reason: "Spam listing" });

    resetApiClientState();
    await signInWithPassword("mod@x.com", "pw");
    const queue = await api.listReports({ status: "OPEN" });
    expect(queue.items.map((r) => r.id)).toEqual([report.id]);

    await api.updateReportStatus(report.id, "RESOLVED");
    expect((await api.listReports({ status: "OPEN" })).items).toHaveLength(0);
    expect((await api.listReports({ status: "RESOLVED" })).items.map((r) => r.id)).toEqual([report.id]);
  });

  it("non-owner: a 403 surfaces the server message and leaves the vehicle intact; regular users cannot moderate", async () => {
    await signInWithPassword("owner@x.com", "pw");
    const { vehicle } = await api.createVehicle(VEHICLE_INPUT);

    resetApiClientState();
    await signInWithPassword("other@x.com", "pw");
    const error = await api.deleteVehicle(vehicle.id).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 403, message: "You can only change your own vehicles." });
    await expect(api.getVehicle(vehicle.id)).resolves.toBeDefined();
    await expect(api.listReports({})).rejects.toMatchObject({ status: 403, message: "Moderator access required." });
  });

  it("session restore: a stored refresh token yields an authenticated request without signing in again", async () => {
    await signInWithPassword("owner@x.com", "pw");
    const saved = mockStored!;
    resetApiClientState(); // simulate an app restart: memory gone, keychain kept
    expect(mockStored).toEqual(saved);

    const { vehicle } = await api.createVehicle(VEHICLE_INPUT);
    expect(vehicle.createdBy).toBe("owner");
    expect(mockStored?.refreshToken).not.toBe(saved.refreshToken); // single-use token was rotated and persisted
  });
});
