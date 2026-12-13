// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { assetBaseUnits } from "../src/flows/security/bountyAsset.ts";

describe("bounty asset base units", () => {
  it("refuses a zero amount instead of returning zero minor units", () => {
    expect(assetBaseUnits("0", 6).kind).toBe("invalid");
    expect(assetBaseUnits("0.000000", 6).kind).toBe("invalid");
  });

  it("refuses an amount past the maximum base units at token decimals", () => {
    // 341 * 10^36 > 2^128 - 1 (MAX_BASE_UNITS); 340 * 10^36 is inside it.
    expect(assetBaseUnits("341", 36).kind).toBe("invalid");
    expect(assetBaseUnits("340", 36)).toEqual({ kind: "units", minor: (340n * 10n ** 36n).toString() });
  });

  it("keeps converting an ordinary positive amount", () => {
    expect(assetBaseUnits("1.5", 6)).toEqual({ kind: "units", minor: "1500000" });
  });
});
