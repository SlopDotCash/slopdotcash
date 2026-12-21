// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { describe, expect, it } from "vitest";
import { assetBaseUnits } from "../src/flows/security/bountyAsset.ts";

describe("asset base units", () => {
  it("reads an amount whose extra fraction digits are only zeros", () => {
    expect(assetBaseUnits("1.1000000", 6)).toEqual({ kind: "units", minor: "1100000" });
    expect(assetBaseUnits("2.0000000", 6)).toEqual({ kind: "units", minor: "2000000" });
  });

  it("still refuses a non-zero digit past the decimals and reads an ordinary amount", () => {
    expect(assetBaseUnits("1.0000001", 6).kind).toBe("invalid");
    expect(assetBaseUnits("1.1", 6)).toEqual({ kind: "units", minor: "1100000" });
  });
});
