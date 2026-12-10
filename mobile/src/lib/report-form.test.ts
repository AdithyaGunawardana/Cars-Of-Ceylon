import { isValidReportReason, REPORT_REASON_MAX, REPORT_REASON_MIN } from "./report-form";

describe("isValidReportReason", () => {
  it("uses the web limits (trimmed, 5-2000)", () => {
    expect([REPORT_REASON_MIN, REPORT_REASON_MAX]).toEqual([5, 2000]);
  });

  it.each([
    ["abcd", false],
    ["    abcd    ", false],
    ["abcde", true],
    ["  abcde  ", true],
    ["x".repeat(2000), true],
    ["x".repeat(2001), false],
    ["", false],
  ])("%j -> %s", (reason, expected) => {
    expect(isValidReportReason(reason)).toBe(expected);
  });
});
