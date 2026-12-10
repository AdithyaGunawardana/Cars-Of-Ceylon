import { describe, expect, it } from "vitest";
import {
  createReportRequestSchema,
  createReportSuccessSchema,
  listReportsQuerySchema,
  listReportsSuccessSchema,
  reportIdParamsSchema,
  reportStatusSchema,
  updateReportStatusRequestSchema,
  updateReportSuccessSchema,
} from "@/lib/contracts/report-contracts";

const ok = (s: { safeParse: (v: unknown) => { success: boolean } }, v: unknown) => s.safeParse(v).success;

describe("status enums", () => {
  it("reportStatusSchema", () => {
    for (const s of ["PENDING", "REVIEWING", "RESOLVED", "REJECTED"]) expect(ok(reportStatusSchema, s)).toBe(true);
    expect(ok(reportStatusSchema, "OPEN")).toBe(false);
  });
  it("updateReportStatusRequestSchema excludes PENDING", () => {
    for (const status of ["REVIEWING", "RESOLVED", "REJECTED"]) expect(ok(updateReportStatusRequestSchema, { status })).toBe(true);
    expect(ok(updateReportStatusRequestSchema, { status: "PENDING" })).toBe(false);
    expect(ok(updateReportStatusRequestSchema, {})).toBe(false);
  });
});

describe("createReportRequestSchema", () => {
  const base = { vehicleId: "v", reason: "12345" };
  it("accepts valid", () => expect(ok(createReportRequestSchema, base)).toBe(true));
  it("reason 5..2000 after trim", () => {
    expect(ok(createReportRequestSchema, { ...base, reason: "1234" })).toBe(false);
    expect(ok(createReportRequestSchema, { ...base, reason: " 1234 " })).toBe(false);
    expect(ok(createReportRequestSchema, { ...base, reason: "a".repeat(2000) })).toBe(true);
    expect(ok(createReportRequestSchema, { ...base, reason: "a".repeat(2001) })).toBe(false);
  });
  it("requires vehicleId and reason", () => {
    expect(ok(createReportRequestSchema, { ...base, vehicleId: "" })).toBe(false);
    expect(ok(createReportRequestSchema, { reason: "12345" })).toBe(false);
    expect(ok(createReportRequestSchema, { vehicleId: "v" })).toBe(false);
  });
});

describe("listReportsQuerySchema", () => {
  it("defaults and coercion", () => {
    expect(listReportsQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    expect(listReportsQuerySchema.parse({ page: "3", pageSize: "50", status: "PENDING" })).toEqual({ page: 3, pageSize: 50, status: "PENDING" });
  });
  it("bounds page >= 1, pageSize 1..50, status enum", () => {
    expect(ok(listReportsQuerySchema, { page: 0 })).toBe(false);
    expect(ok(listReportsQuerySchema, { pageSize: 0 })).toBe(false);
    expect(ok(listReportsQuerySchema, { pageSize: 1 })).toBe(true);
    expect(ok(listReportsQuerySchema, { pageSize: 51 })).toBe(false);
    expect(ok(listReportsQuerySchema, { status: "X" })).toBe(false);
  });
});

describe("reportIdParamsSchema", () => {
  it("non-empty id", () => {
    expect(ok(reportIdParamsSchema, { id: "a" })).toBe(true);
    expect(ok(reportIdParamsSchema, { id: "" })).toBe(false);
  });
});

describe("success schemas", () => {
  it("create/update passthrough extra fields, require id", () => {
    for (const s of [createReportSuccessSchema, updateReportSuccessSchema]) {
      const r = s.safeParse({ report: { id: "1", extra: true } });
      expect(r.success && r.data.report).toEqual({ id: "1", extra: true });
      expect(ok(s, { report: { id: "" } })).toBe(false);
    }
  });
  it("list pagination bounds", () => {
    const pagination = { page: 1, pageSize: 1, total: 0, totalPages: 0 };
    expect(ok(listReportsSuccessSchema, { items: [{ id: "1" }], pagination })).toBe(true);
    expect(ok(listReportsSuccessSchema, { items: [], pagination: { ...pagination, page: 0 } })).toBe(false);
    expect(ok(listReportsSuccessSchema, { items: [], pagination: { ...pagination, pageSize: 0 } })).toBe(false);
    expect(ok(listReportsSuccessSchema, { items: [], pagination: { ...pagination, total: -1 } })).toBe(false);
    expect(ok(listReportsSuccessSchema, { items: [], pagination: { ...pagination, totalPages: -1 } })).toBe(false);
    expect(ok(listReportsSuccessSchema, { items: [{ id: "" }], pagination })).toBe(false);
  });
});
