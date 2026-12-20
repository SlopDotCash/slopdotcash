// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { describe, expect, it } from "vitest";
import { assetBaseUnits } from "../src/flows/security/bountyAsset.ts";

describe("typed asset amount base units", () => {
  it("reads extra fraction digits that are only zeros as the exact amount", () => {
    expect(assetBaseUnits("1.5000000", 6)).toEqual({ kind: "units", minor: "1500000" });
    expect(assetBaseUnits("2.0000000", 6)).toEqual({ kind: "units", minor: "2000000" });
  });

  it("still refuses a fraction that is finer than the asset's decimals", () => {
    expect(assetBaseUnits("1.5000001", 6).kind).toBe("invalid");
    expect(assetBaseUnits("0.0000001", 6).kind).toBe("invalid");
  });
});
