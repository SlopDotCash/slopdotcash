// spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer's payouts"
import { describe, expect, it } from "vitest";
import { reviewFundReportPath } from "../src/kernels/reviewFundReport.ts";

describe("review fund report cursor", () => {
  it("refuses a fractional, NaN, infinite, or negative after cursor", () => {
    for (const after of [1.5, Number.NaN, Number.POSITIVE_INFINITY, -1])
      expect(() => reviewFundReportPath("project", "fund", "2026-12", after)).toThrow(RangeError);
  });
  it("still builds the first page and a cursor page", () => {
    expect(reviewFundReportPath("project", "fund", "2026-12")).toBe("/api/v1/payments/projects/project/review-funds/fund/months/2026-12");
    expect(reviewFundReportPath("project", "fund", "2026-12", 7)).toBe("/api/v1/payments/projects/project/review-funds/fund/months/2026-12?after=7&limit=100");
  });
});
