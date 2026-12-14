// spec/frontend/projections.md, "Award, funding and settlement status are independent facts"
import { describe, expect, it } from "vitest";
import { amountText, editableUnits } from "../src/screens/funding/awards/month.ts";

describe("award amount base units", () => {
  it("an empty or non-decimal base amount is shown as given, never as zero (spec/frontend/projections.md, \"Award, funding and settlement status are independent facts\")", () => {
    expect(editableUnits("", 6)).toBe("");
    expect(editableUnits(" ", 6)).toBe(" ");
    expect(editableUnits("0x10", 6)).toBe("0x10");
    expect(editableUnits("1500000", 6)).toBe("1.5");
    expect(editableUnits("0", 6)).toBe("0");

    const amount = amountText({ network: "base-mainnet", assetAddress: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", assetDecimals: 6, symbol: "USDC" });
    expect(amount("")).toBe(" token base units");
    expect(amount("0x10")).toBe("0x10 token base units");
    expect(amount("1500000")).toBe("1.5 USDC");
    expect(amount("0")).toBe("0 USDC");
  });
});
