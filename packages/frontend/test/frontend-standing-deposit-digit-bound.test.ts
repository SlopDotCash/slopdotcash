import { describe, expect, it } from "vitest";
import { formatTokenUnits, standingDepositItem } from "../src/kernels/standingDepositItem.ts";

describe("standing deposit digit bounds", () => {
  it("an amount past the uint256 digit count is not read as a base-unit amount", () => {
    const tooWide = `1${"0".repeat(78)}`;
    expect(formatTokenUnits(tooWide, 18)).toBe(tooWide);
    expect(formatTokenUnits("1500000000000000000", 18)).toBe("1.5");
  });

  it("a GitHub id past the uint64 digit count mints no item", () => {
    expect(standingDepositItem("1".repeat(21), 1)).toBe("");
    expect(standingDepositItem("12345", 1)).not.toBe("");
  });
});
