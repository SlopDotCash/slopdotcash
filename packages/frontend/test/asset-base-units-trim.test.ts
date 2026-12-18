// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { describe, expect, it } from "vitest";
import { assetBaseUnits } from "../src/flows/security/bountyAsset.ts";

describe("assetBaseUnits", () => {
  it("reads a typed amount with surrounding space at its value", () => {
    expect(assetBaseUnits(" 1.5 ", 6)).toEqual({ kind: "units", minor: "1500000" });
    expect(assetBaseUnits("\t2\n", 6)).toEqual({ kind: "units", minor: "2000000" });
    expect(assetBaseUnits(" 1.5.2 ", 6).kind).toBe("invalid");
  });
});
