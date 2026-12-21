// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { formatSlopAmount, formatTokenUnits, standingDepositItem } from "../src/kernels/standingDepositItem.ts";

describe("standing deposit padding", () => {
  it("reads a padded amount and GitHub id as the same record", () => {
    expect(formatSlopAmount(" 1000000000000000000 ")).toBe("1 SLOP");
    expect(formatTokenUnits(" 1500000 ", 6)).toBe("1.5");
    expect(standingDepositItem(" 123 ", 1)).toBe(standingDepositItem("123", 1));
    expect(standingDepositItem("123", 1)).not.toBe("");
  });

  it("still falls back for a record that is not canonical", () => {
    expect(formatSlopAmount("abc")).toBe("abc SLOP");
    expect(standingDepositItem(" 0 ", 1)).toBe("");
    expect(standingDepositItem("12a", 1)).toBe("");
  });
});
