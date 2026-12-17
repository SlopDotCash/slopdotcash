import { describe, expect, it } from "vitest";
import { formatSlopAmount, formatTokenUnits } from "../src/kernels/standingDepositItem.ts";
describe("unreadable token amount", () => {
  it("an unreadable token amount is not echoed as an amount", () => {
    expect(formatTokenUnits("not-a-number", 18)).toBe("");
    expect(formatSlopAmount("1.5")).toBe("");
    expect(formatTokenUnits("1000000000000000000", 18)).toBe("1");
    expect(formatSlopAmount("1000000000000000000")).toBe("1 SLOP");
  });
});
