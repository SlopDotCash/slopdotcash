// spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer's payouts"
import { describe, expect, it } from "vitest";
import { reviewFundReportPath } from "../src/kernels/reviewFundReport.ts";
describe("review fund after whole", () => {
  it("an impossible cursor is refused", () => {
    expect(() => reviewFundReportPath("proj", "fund", "2026-12", 1.5)).toThrow(RangeError);
    expect(() => reviewFundReportPath("proj", "fund", "2026-12", Number.NaN)).toThrow(RangeError);
    expect(() => reviewFundReportPath("proj", "fund", "2026-12", Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
  it("whole cursors still page", () => {
    expect(reviewFundReportPath("proj", "fund", "2026-12")).toBe("/api/v1/payments/projects/proj/review-funds/fund/months/2026-12");
    expect(reviewFundReportPath("proj", "fund", "2026-12", 0)).toBe("/api/v1/payments/projects/proj/review-funds/fund/months/2026-12");
    expect(reviewFundReportPath("proj", "fund", "2026-12", 7)).toBe("/api/v1/payments/projects/proj/review-funds/fund/months/2026-12?after=7&limit=100");
  });
});
