import { beforeEach, describe, expect, it } from "vitest";
import { GET as listOwnReports } from "@/app/api/account/reports/route";
import { ownReportListWireSchema } from "@/lib/contracts/response-schemas";
import { actAs, call, createUser, createVehicle, db, expectSchema, resetState } from "../support/harness";

describe("GET /api/account/reports (real Postgres)", () => {
  beforeEach(resetState);

  it("requires a session", async () => {
    expect((await call(listOwnReports)).status).toBe(401);
  });

  it("lists only the caller's reports, newest first, paginated, without moderator identity", async () => {
    const owner = await createUser();
    const reporter = await createUser();
    const other = await createUser();
    const moderator = await createUser("MODERATOR");
    const vehicle = await createVehicle(owner);

    const base = Date.parse("2026-01-01T00:00:00.000Z");
    for (let i = 0; i < 3; i++) {
      await db.report.create({
        data: {
          vehicleId: vehicle.id,
          createdById: reporter.id,
          reason: `Mine number ${i}`,
          createdAt: new Date(base + i * 1000),
          ...(i === 2 ? { status: "RESOLVED" as const, moderatedById: moderator.id, moderatedAt: new Date(base + 5000) } : {}),
        },
      });
    }
    await db.report.create({ data: { vehicleId: vehicle.id, createdById: other.id, reason: "Someone else's" } });

    actAs(reporter);
    const res = await call(listOwnReports, { query: { pageSize: "2" } });
    expect(res.status).toBe(200);
    const body = expectSchema(ownReportListWireSchema, res.body);
    expect(body.items.map((i) => i.reason)).toEqual(["Mine number 2", "Mine number 1"]);
    expect(body.pagination).toEqual({ page: 1, pageSize: 2, total: 3, totalPages: 2 });
    expect(body.items[0].moderatedAt).not.toBeNull();
    expect(JSON.stringify(res.body)).not.toContain(moderator.id);

    const second = await call(listOwnReports, { query: { page: "2", pageSize: "2" } });
    expect(expectSchema(ownReportListWireSchema, second.body).items.map((i) => i.reason)).toEqual(["Mine number 0"]);
  });

  it("hides the vehicle summary once the vehicle is deleted or hidden", async () => {
    const owner = await createUser();
    const reporter = await createUser();
    const deleted = await createVehicle(owner);
    const hidden = await createVehicle(owner);
    const visible = await createVehicle(owner);
    for (const v of [deleted, hidden, visible]) {
      await db.report.create({ data: { vehicleId: v.id, createdById: reporter.id, reason: `About ${v.id}` } });
    }
    await db.vehicle.update({ where: { id: deleted.id }, data: { deletedAt: new Date(), deletedById: owner.id } });
    await db.vehicle.update({ where: { id: hidden.id }, data: { hiddenAt: new Date() } });

    actAs(reporter);
    const res = await call(listOwnReports);
    const byVehicle = new Map(expectSchema(ownReportListWireSchema, res.body).items.map((i) => [i.vehicleId, i]));
    expect(byVehicle.get(deleted.id)?.vehicle).toBeNull();
    expect(byVehicle.get(hidden.id)?.vehicle).toBeNull();
    expect(byVehicle.get(visible.id)?.vehicle).toMatchObject({ id: visible.id, manufacturer: "Austin" });
  });
});
