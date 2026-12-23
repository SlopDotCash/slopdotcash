// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { formatSlopAmount } from "../src/kernels/standingDepositItem.ts";
describe("SLOP amount recording spelling", () => {
  it("formats a padded amount the same as an ordinary one", () => {
    expect(formatSlopAmount(" 1500000000000000000 ")).toBe("1.5 SLOP");
    expect(formatSlopAmount(" 0 ")).toBe("0 SLOP");
    expect(formatSlopAmount(" 2000000000000000000000 ")).toBe("2,000 SLOP");
  });
  it("still formats an ordinary amount as before", () => {
    expect(formatSlopAmount("1500000000000000000")).toBe("1.5 SLOP");
    expect(formatSlopAmount("0")).toBe("0 SLOP");
    expect(formatSlopAmount("abc")).toBe("abc SLOP");
  });
});
