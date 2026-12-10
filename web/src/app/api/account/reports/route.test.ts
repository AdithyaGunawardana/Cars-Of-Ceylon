import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api-auth", () => ({
  requireSession: vi.fn(),
  loadAuthzUser: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    report: { findMany: vi.fn(), count: vi.fn() },
    // Vehicle owners: "owner" is PUBLIC unless a test overrides it; "private-owner" is a PRIVATE account
    // (lib/visibility.ts loadAccountAccess).
    user: {
      findMany: vi.fn(async ({ where }: { where: { id: { in: string[] } } }) =>
        where.id.in.map((id) => ({ id, profileVisibility: id.startsWith("private-") ? "PRIVATE" : "PUBLIC" })),
      ),
    },
    follow: {
      findMany: vi.fn(async () => [
        { followeeId: "private-followed", status: "ACCEPTED" },
        { followeeId: "private-pending", status: "PENDING" },
      ]),
    },
  },
}));

import { loadAuthzUser, requireSession } from "@/lib/api-auth";
import { ownReportListWireSchema } from "@/lib/contracts/response-schemas";
import { prisma } from "@/lib/prisma";
import { GET } from "./route";

const vehicle = (overrides: Record<string, unknown> = {}) => ({
  id: "v1",
  manufacturer: "Austin",
  model: "A40",
  year: 1960,
  visibility: "PUBLIC",
  createdByUserId: "owner",
  deletedAt: null,
  hiddenAt: null,
  ...overrides,
});

const row = (id: string, vehicleOverrides: Record<string, unknown> = {}, overrides: Record<string, unknown> = {}) => ({
  id,
  vehicleId: "v1",
  reason: "Looks fake to me",
  status: "PENDING",
  createdAt: new Date("2026-01-02T00:00:00.000Z"),
  moderatedAt: null,
  vehicle: vehicle(vehicleOverrides),
  ...overrides,
});

const get = (query = "") => GET(new Request(`http://localhost/api/account/reports${query}`));

describe("GET /api/account/reports", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireSession).mockResolvedValue({ ok: true, userId: "u1" });
    vi.mocked(loadAuthzUser).mockResolvedValue({ ok: true, user: { id: "u1", role: "USER" } });
    vi.mocked(prisma.report.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.report.count).mockResolvedValue(0 as never);
  });

  it("returns 401 when signed out", async () => {
    vi.mocked(requireSession).mockResolvedValue({ ok: false, response: Response.json({ error: "Unauthorized" }, { status: 401 }) } as never);
    const res = await get();
    expect(res.status).toBe(401);
    expect(prisma.report.findMany).not.toHaveBeenCalled();
  });

  it("queries only the caller's reports, newest first, and matches the strict schema", async () => {
    vi.mocked(prisma.report.findMany).mockResolvedValue([row("r2"), row("r1", {}, { status: "RESOLVED", moderatedAt: new Date("2026-01-03T00:00:00.000Z") })] as never);
    vi.mocked(prisma.report.count).mockResolvedValue(2 as never);

    const res = await get();
    expect(res.status).toBe(200);
    const args = vi.mocked(prisma.report.findMany).mock.calls[0][0]!;
    expect(args.where).toEqual({ createdById: "u1" });
    expect(args.orderBy).toEqual([{ createdAt: "desc" }, { id: "desc" }]);
    expect(vi.mocked(prisma.report.count).mock.calls[0][0]).toEqual({ where: { createdById: "u1" } });

    const body = ownReportListWireSchema.parse(await res.json());
    expect(body.items.map((i) => i.id)).toEqual(["r2", "r1"]);
    expect(body.items[1].moderatedAt).toBe("2026-01-03T00:00:00.000Z");
    expect(body.items[0].vehicle).toEqual({ id: "v1", manufacturer: "Austin", model: "A40", year: 1960 });
    // The moderator's identity is never selected or returned.
    expect(JSON.stringify(body)).not.toMatch(/moderatedBy/);
    expect(JSON.stringify(vi.mocked(prisma.report.findMany).mock.calls[0][0])).not.toMatch(/moderatedBy/);
  });

  it("paginates and filters by status", async () => {
    vi.mocked(prisma.report.count).mockResolvedValue(45 as never);
    const res = await get("?page=3&pageSize=10&status=PENDING");
    const args = vi.mocked(prisma.report.findMany).mock.calls[0][0]!;
    expect(args.skip).toBe(20);
    expect(args.take).toBe(10);
    expect(args.where).toEqual({ createdById: "u1", status: "PENDING" });
    const body = ownReportListWireSchema.parse(await res.json());
    expect(body.pagination).toEqual({ page: 3, pageSize: 10, total: 45, totalPages: 5 });
  });

  it("defaults to page 1 / 20 and rejects invalid query", async () => {
    const body = ownReportListWireSchema.parse(await (await get()).json());
    expect(body.pagination).toEqual({ page: 1, pageSize: 20, total: 0, totalPages: 0 });
    expect((await get("?pageSize=500")).status).toBe(400);
    expect((await get("?page=0")).status).toBe(400);
  });

  it("returns vehicle null for a PUBLIC vehicle of a private account unless the caller follows it (ACCEPTED)", async () => {
    vi.mocked(prisma.report.findMany).mockResolvedValue([
      row("r1", { createdByUserId: "private-owner" }),
      row("r2", { createdByUserId: "private-pending" }),
      row("r3", { createdByUserId: "private-followed" }),
    ] as never);
    vi.mocked(prisma.report.count).mockResolvedValue(3 as never);

    const body = ownReportListWireSchema.parse(await (await get()).json());
    expect(body.items.map((i) => i.vehicle === null)).toEqual([true, true, false]);
  });

  it("returns vehicle null when the vehicle is deleted or hidden, but keeps the vehicleId", async () => {
    vi.mocked(prisma.report.findMany).mockResolvedValue([
      row("r1", { deletedAt: new Date() }),
      row("r2", { hiddenAt: new Date() }),
      row("r3", { visibility: "PRIVATE" }),
      row("r4", { visibility: "PRIVATE", createdByUserId: "u1" }),
    ] as never);
    vi.mocked(prisma.report.count).mockResolvedValue(4 as never);

    const body = ownReportListWireSchema.parse(await (await get()).json());
    expect(body.items.map((i) => i.vehicle === null)).toEqual([true, true, true, false]);
    expect(body.items.every((i) => i.vehicleId === "v1")).toBe(true);
    expect(JSON.stringify(body.items[0])).not.toMatch(/Austin|A40/);
  });
});
