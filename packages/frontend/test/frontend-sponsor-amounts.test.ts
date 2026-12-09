// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { formatMinorAsset, formatMinorInput } from "../src/screens/public/sponsorProgrammeAmounts.ts";

describe("sponsor programme amount display", () => {
  it("formats an accumulated balance past the single-transfer ceiling in asset units", () => {
    const total = (((1n << 128n) - 1n) * 3n).toString();
    expect(formatMinorAsset(total, "USDC")).toBe("1,020,847,100,762,815,390,390,123,822,295,304.634365 USDC");
    expect(formatMinorInput(total)).toBe("1020847100762815390390390123822295304.634365");
  });
});
