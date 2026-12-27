// spec/settlement/reviewFund.md, "Settlement emits one receipt per counted decision, stops cleanly at cap or budget, and totals each maintainer's payouts"
import { assert, describe, it } from "@effect/vitest";
import { reviewFundReportPath } from "../src/kernels/reviewFundReport.ts";

describe("review fund report after cursor", () => {
  it("refuses a cursor that is not a whole receipt sequence", () => {
    for (const after of [1.5, -1, -42, Number.NaN, Number.POSITIVE_INFINITY]) {
      assert.throws(() => reviewFundReportPath("demo", "pilot-fund", "2027-01", after), RangeError);
    }
  });

  it("keeps the first page and whole-sequence cursors unchanged", () => {
    const base = "/api/v1/payments/projects/demo/review-funds/pilot-fund/months/2027-01";
    assert.strictEqual(reviewFundReportPath("demo", "pilot-fund", "2027-01"), base);
    assert.strictEqual(reviewFundReportPath("demo", "pilot-fund", "2027-01", 0), base);
    assert.strictEqual(reviewFundReportPath("demo", "pilot-fund", "2027-01", 42), `${base}?after=42&limit=100`);
  });
});
