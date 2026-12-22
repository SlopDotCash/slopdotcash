// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { formatSlopAmount, formatTokenUnits, standingDepositItem } from "../src/kernels/standingDepositItem.ts";

describe("standing deposit recording spelling", () => {
  it("derives a padded deposit item the same as an ordinary one", () => {
    expect(standingDepositItem(" 12345 ", 1)).toBe(standingDepositItem("12345", 1));
    expect(standingDepositItem("12345", 1)).not.toBe("");
    expect(standingDepositItem("12345", 2)).not.toBe(standingDepositItem("12345", 1));
    expect(standingDepositItem(" nobody ", 1)).toBe("");
  });

  it("formats a padded amount the same as an ordinary one", () => {
    expect(formatSlopAmount(" 1000000000000000000 ")).toBe(formatSlopAmount("1000000000000000000"));
    expect(formatSlopAmount("1000000000000000000")).toContain("SLOP");
    expect(formatTokenUnits(" 1000000 ", 6)).toBe(formatTokenUnits("1000000", 6));
    expect(formatTokenUnits(" many ", 6)).toBe("many");
  });
});
