// spec/settlement/reviewFund.md, "Story: Pay a flat fee for each qualifying review decision"
import { describe, expect, it } from "vitest";
import { computePayoutSourceDigest, formatFundAmount, reviewFundReceiptPath, reviewFundReportPath, reviewFundsListPath } from "../src/kernels/reviewFundReport.ts";

describe("review fund recording spelling", () => {
  it("names a padded review fund the same as an ordinary one", () => {
    expect(reviewFundsListPath(" Alpha ")).toBe(reviewFundsListPath("alpha"));
    expect(reviewFundReportPath(" Alpha ", " Fund-A ", " 2026-12 ")).toBe(reviewFundReportPath("alpha", "fund-a", "2026-12"));
    expect(reviewFundReceiptPath(" Alpha ", " Fund-A ", " 2026-12 ", 3)).toBe(reviewFundReceiptPath("alpha", "fund-a", "2026-12", 3));
    expect(formatFundAmount(" 1250000 ", 6)).toBe(formatFundAmount("1250000", 6));
    expect(computePayoutSourceDigest(" Fund-A ", " 2026-12 ", " 123 ", " 500 ", ` ${"AB".repeat(32)} `))
      .toBe(computePayoutSourceDigest("fund-a", "2026-12", "123", "500", "ab".repeat(32)));
  });

  it("still names an ordinary review fund as before", () => {
    expect(reviewFundReportPath("alpha", "fund-a", "2026-12")).toBe("/api/v1/payments/projects/alpha/review-funds/fund-a/months/2026-12");
    expect(() => reviewFundsListPath("not a project")).toThrow(RangeError);
    expect(formatFundAmount("not an amount", 6)).toBe("not an amount");
  });
});
