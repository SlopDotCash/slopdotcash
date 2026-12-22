// spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision"
import { describe, expect, it } from "vitest";
import { reviewFundReceiptPath, reviewFundReportPath, reviewFundsListPath } from "../src/kernels/reviewFundReport.ts";

describe("review fund recording spelling", () => {
  it("names a padded review fund the same as an ordinary one", () => {
    expect(reviewFundsListPath(" Alpha ")).toBe(reviewFundsListPath("alpha"));
    expect(reviewFundReportPath(" Alpha ", " Fund-1 ", " 2026-12 ")).toBe(reviewFundReportPath("alpha", "fund-1", "2026-12"));
    expect(reviewFundReceiptPath(" Alpha ", " Fund-1 ", " 2026-12 ", 1)).toBe(reviewFundReceiptPath("alpha", "fund-1", "2026-12", 1));
  });

  it("still names an ordinary review fund as before", () => {
    expect(reviewFundsListPath("alpha")).toBe("/api/v1/payments/projects/alpha/review-funds");
    expect(() => reviewFundsListPath("not a project")).toThrow(RangeError);
  });
});
