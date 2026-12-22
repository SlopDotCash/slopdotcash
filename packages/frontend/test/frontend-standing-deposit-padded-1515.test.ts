// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { formatSlopAmount, formatTokenUnits, standingDepositItem } from "../src/kernels/standingDepositItem.ts";

describe("standing deposit recording spelling", () => {
  it("names the same item for a padded id as for an ordinary one", () => {
    expect(standingDepositItem(" 12345 ", 1)).toBe(standingDepositItem("12345", 1));
    expect(standingDepositItem("12345", 1)).not.toBe("");
    expect(standingDepositItem("   ", 1)).toBe("");
    expect(standingDepositItem("0", 1)).toBe("");
  });

  it("formats a padded amount the same as an ordinary one", () => {
    expect(formatSlopAmount(" 1500000000000000000 ")).toBe(formatSlopAmount("1500000000000000000"));
    expect(formatSlopAmount("1500000000000000000")).toContain("SLOP");
    expect(formatTokenUnits(" 1500000 ", 6)).toBe(formatTokenUnits("1500000", 6));
    expect(formatSlopAmount(" abc ")).toBe("abc SLOP");
    expect(formatTokenUnits(" abc ", 6)).toBe("abc");
  });
});
