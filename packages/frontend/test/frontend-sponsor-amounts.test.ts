// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { formatMinorAsset, formatMinorInput, parseStableDisplayToMinor } from "../src/screens/public/sponsorProgrammeAmounts.ts";

describe("sponsor programme amount display", () => {
  it("formats an accumulated balance past the single-transfer ceiling in asset units", () => {
    const total = (((1n << 128n) - 1n) * 3n).toString();
    expect(formatMinorAsset(total, "USDC")).toBe("1,020,847,100,762,815,390,390,123,822,295,304.634365 USDC");
    expect(formatMinorInput(total)).toBe("1020847100762815390390123822295304.634365");
  });
  it("refuses a typed amount past the uint128 minor-unit bound the backend accepts", () => {
    expect(parseStableDisplayToMinor("340282366920938463463374607431768.211455")).toBe("340282366920938463463374607431768211455");
    expect(parseStableDisplayToMinor("340282366920938463463374607431768.211456")).toBeUndefined();
    expect(parseStableDisplayToMinor("999999999999999999999999999999999999999")).toBeUndefined();
    expect(parseStableDisplayToMinor("12.5")).toBe("12500000");
  });
});
