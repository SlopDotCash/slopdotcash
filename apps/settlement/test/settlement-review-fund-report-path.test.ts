// spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer's payouts"
import { describe, expect, it } from "vitest";
import { reviewFundReportPath } from "../src/kernels/reviewFundReport.ts";

describe('review fund report path (spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer\'s payouts")', () => {
  it("refuses a receipt cursor that names no sequence", () => {
    for (const after of [1.5, Number.NaN, -3, Number.POSITIVE_INFINITY]) {
      expect(() => reviewFundReportPath("demo", "pilot-fund", "2027-01", after)).toThrow(RangeError);
    }
  });

  it("keeps the first page and a whole-sequence cursor", () => {
    const base = "/api/v1/payments/projects/demo/review-funds/pilot-fund/months/2027-01";
    expect(reviewFundReportPath("demo", "pilot-fund", "2027-01")).toBe(base);
    expect(reviewFundReportPath("demo", "pilot-fund", "2027-01", 0)).toBe(base);
    expect(reviewFundReportPath("demo", "pilot-fund", "2027-01", 100)).toBe(`${base}?after=100&limit=100`);
  });
});
