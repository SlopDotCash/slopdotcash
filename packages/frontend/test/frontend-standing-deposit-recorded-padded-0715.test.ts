// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { formatSlopAmount, formatTokenUnits, standingDepositItem } from "../src/kernels/standingDepositItem.ts";

describe("standing deposit recording spelling", () => {
  it("names a padded standing deposit the same as an ordinary one", () => {
    expect(standingDepositItem(" 123 ", 1)).toBe(standingDepositItem("123", 1));
    expect(standingDepositItem(" 123 ", 1)).not.toBe("");
    expect(formatSlopAmount(" 1500000000000000000 ")).toBe(formatSlopAmount("1500000000000000000"));
    expect(formatTokenUnits(" 1500000 ", 6)).toBe("1.5");
    expect(formatTokenUnits(" not-an-amount ", 6)).toBe("not-an-amount");
    expect(formatSlopAmount(" abc ")).toBe("abc SLOP");
  });

  it("still names an ordinary standing deposit as before", () => {
    expect(standingDepositItem("123", 1)).not.toBe("");
    expect(standingDepositItem("not-an-id", 1)).toBe("");
    expect(standingDepositItem("0", 1)).toBe("");
    expect(formatTokenUnits("not-an-amount", 6)).toBe("not-an-amount");
  });
});
