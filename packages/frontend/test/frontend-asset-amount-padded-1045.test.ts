import { describe, expect, it } from "vitest";
import { assetBaseUnits } from "../src/flows/security/bountyAsset.ts";

describe("assetBaseUnits padding", () => {
  it("reads a padded amount like the other amount fields", () => {
    expect(assetBaseUnits(" 1.5 ", 6)).toEqual({ kind: "units", minor: "1500000" });
    expect(assetBaseUnits("\t2\n", 6)).toEqual({ kind: "units", minor: "2000000" });
  });
  it("still refuses a non-plain amount", () => {
    expect(assetBaseUnits(" 1.5x ", 6).kind).toBe("invalid");
    expect(assetBaseUnits("   ", 6).kind).toBe("invalid");
  });
});
