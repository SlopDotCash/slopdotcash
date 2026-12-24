import { describe, expect, it } from "vitest";
import { formatSlopAmount, formatTokenUnits, standingDepositItem } from "../src/kernels/standingDepositItem.ts";

describe("a standing deposit recorded with padding", () => {
  it("still formats its amount exactly as the unpadded recording", () => {
    expect(formatTokenUnits(" 1500000 ", 6)).toBe(formatTokenUnits("1500000", 6));
    expect(formatTokenUnits(" 1500000 ", 6)).not.toBe(" 1500000 ");
    expect(formatSlopAmount(" 1000000000000000000 ")).toBe(formatSlopAmount("1000000000000000000"));
    expect(standingDepositItem(" 123 ", 1)).toBe(standingDepositItem("123", 1));
    expect(standingDepositItem("123", 1)).not.toBe("");
  });
  it("still shows a non-numeric amount as recorded and yields no item for a bad id", () => {
    expect(formatTokenUnits(" 12a ", 6)).toBe(" 12a ");
    expect(standingDepositItem(" 12a ", 1)).toBe("");
    expect(standingDepositItem("123", 0)).toBe("");
  });
});
