import { beforeEach, describe, expect, it, vi } from "vitest";

const findMany = vi.fn();
const count = vi.fn();
vi.mock("@/lib/prisma", () => ({
  prisma: {
    moderationLog: { findMany: (...a: unknown[]) => findMany(...a), count: (...a: unknown[]) => count(...a) },
  },
}));

import { listModerationLog, writeModerationLog } from "@/lib/moderation-log";

beforeEach(() => {
  findMany.mockReset();
  count.mockReset();
});

describe("writeModerationLog", () => {
  const client = () => ({ moderationLog: { create: vi.fn().mockResolvedValue({ id: "l1" }) } });

  it("writes actor, action, target and reason through the given client", async () => {
    const c = client();
    const result = await writeModerationLog(c as never, {
      actorId: "u1",
      action: "CONTENT_HIDE" as never,
      targetType: "VEHICLE" as never,
      targetId: "v1",
      reason: "spam",
      metadata: { a: 1 },
    });
    expect(result).toEqual({ id: "l1" });
    expect(c.moderationLog.create).toHaveBeenCalledWith({
      data: { actorId: "u1", action: "CONTENT_HIDE", targetType: "VEHICLE", targetId: "v1", reason: "spam", metadata: { a: 1 } },
    });
  });

  it("defaults a missing reason to null and leaves metadata undefined", async () => {
    const c = client();
    await writeModerationLog(c as never, {
      actorId: "u1",
      action: "CONTENT_HIDE" as never,
      targetType: "VEHICLE" as never,
      targetId: "v1",
    });
    const data = c.moderationLog.create.mock.calls[0][0].data;
    expect(data.reason).toBeNull();
    expect(data.metadata).toBeUndefined();
  });
});

describe("listModerationLog", () => {
  it("paginates newest first with skip/take and computes totals", async () => {
    findMany.mockResolvedValue([{ id: "l1" }]);
    count.mockResolvedValue(45);
    const res = await listModerationLog({ page: 3, pageSize: 20 });
    const arg = findMany.mock.calls[0][0];
    expect(arg.skip).toBe(40);
    expect(arg.take).toBe(20);
    expect(arg.orderBy).toEqual([{ createdAt: "desc" }, { id: "desc" }]);
    expect(arg.include).toEqual({ actor: { select: { id: true, name: true } } });
    expect(arg.where).toEqual({});
    expect(res).toEqual({ items: [{ id: "l1" }], pagination: { page: 3, pageSize: 20, total: 45, totalPages: 3 } });
  });

  it("applies filters to both the list and the count", async () => {
    findMany.mockResolvedValue([]);
    count.mockResolvedValue(0);
    const res = await listModerationLog({
      page: 1,
      pageSize: 10,
      action: "CONTENT_HIDE" as never,
      targetType: "VEHICLE" as never,
      targetId: "v9",
    });
    const where = { action: "CONTENT_HIDE", targetType: "VEHICLE", targetId: "v9" };
    expect(findMany.mock.calls[0][0].where).toEqual(where);
    expect(count).toHaveBeenCalledWith({ where });
    expect(res.pagination.totalPages).toBe(0);
  });
});
