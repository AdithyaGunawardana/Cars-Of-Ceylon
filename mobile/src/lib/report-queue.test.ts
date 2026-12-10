import { canGoNext, canGoPrev, changeStatus, clampPage, goToPage, initialQueueState, REPORT_STATUS_FILTERS, reporterLabel } from "./report-queue";

describe("report queue state", () => {
  it("resets to page 1 when the filter changes", () => {
    expect(changeStatus({ status: "", page: 3 }, "PENDING")).toEqual({ status: "PENDING", page: 1 });
  });

  it("keeps the page when the filter is unchanged", () => {
    const state = { status: "PENDING", page: 3 };
    expect(changeStatus(state, "PENDING")).toBe(state);
  });

  it("keeps the status filter when paging", () => {
    expect(goToPage({ status: "REVIEWING", page: 1 }, 2, 5)).toEqual({ status: "REVIEWING", page: 2 });
  });

  it("clamps page bounds", () => {
    expect(goToPage(initialQueueState, 0, 5).page).toBe(1);
    expect(goToPage(initialQueueState, 9, 5).page).toBe(5);
    expect(goToPage(initialQueueState, 4, 0).page).toBe(1);
  });

  it("disables controls at the ends", () => {
    expect(canGoPrev(1)).toBe(false);
    expect(canGoPrev(2)).toBe(true);
    expect(canGoNext(5, 5)).toBe(false);
    expect(canGoNext(4, 5)).toBe(true);
    expect(canGoNext(1, 0)).toBe(false);
  });

  it("clampPage steps back when the last page disappears", () => {
    expect(clampPage(4, 3)).toBe(3);
    expect(clampPage(2, 3)).toBe(2);
    expect(clampPage(2, 0)).toBe(1);
  });
});

describe("status filters and reporter label", () => {
  it("offers all four statuses plus All, in order", () => {
    expect(REPORT_STATUS_FILTERS.map((f) => f.value)).toEqual(["", "PENDING", "REVIEWING", "RESOLVED", "REJECTED"]);
  });
  it("labels the reporter with a fallback", () => {
    expect(reporterLabel({ name: " Sam " })).toBe("Sam");
    expect(reporterLabel({ name: null })).toBe("Unknown");
    expect(reporterLabel(undefined)).toBe("Unknown");
  });
});
