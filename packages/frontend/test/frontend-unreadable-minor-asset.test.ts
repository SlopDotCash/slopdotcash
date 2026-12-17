import { describe, expect, it } from "vitest";
import { formatMinorAsset } from "../src/screens/public/sponsorProgrammeAmounts.ts";
describe("unreadable minor asset", () => {
  it("an unreadable minor amount is not echoed as an asset amount", () => {
    expect(formatMinorAsset("01", "USDC")).toBe("");
    expect(formatMinorAsset("not-a-number", "USDC")).toBe("");
    expect(formatMinorAsset("1500000", "USDC")).toBe("1.5 USDC");
    expect(formatMinorAsset("0", "USDC")).toBe("0 USDC");
  });
});
