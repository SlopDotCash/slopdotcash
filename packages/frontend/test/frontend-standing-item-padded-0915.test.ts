// spec/frontend/feePages.md, "A pay page offers a way to pay only from a record that equals the published terms"
import { describe, expect, it } from "vitest";
import { formatTokenUnits, standingDepositItem } from "../src/kernels/standingDepositItem.ts";

describe("standing deposit reading", () => {
  it("reads padded recorded values as their values", () => {
    expect(standingDepositItem(" 123 ", 1)).toBe(standingDepositItem("123", 1));
    expect(standingDepositItem(" 123 ", 1)).not.toBe("");
    expect(standingDepositItem(" 0 ", 1)).toBe("");
    expect(formatTokenUnits(" 1500000 ", 6)).toBe("1.5");
    expect(formatTokenUnits(" 01x ", 6)).toBe(" 01x ");
  });
});
