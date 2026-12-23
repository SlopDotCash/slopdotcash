// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { formatMinorAsset, formatMinorInput } from "../src/screens/public/sponsorProgrammeAmounts.ts";
describe("sponsor amount recorded padded or with leading zeros", () => {
  it("displays a padded or zero-led minor amount in asset units", () => {
    expect(formatMinorAsset(" 01000000 ", "USDC")).toBe("1 USDC");
    expect(formatMinorAsset("0000001", "USDC")).toBe("0.000001 USDC");
    expect(formatMinorInput(" 02500000 ")).toBe("2.5");
  });
  it("still displays a canonical amount and falls back on an unparsable one", () => {
    expect(formatMinorAsset("1000000", "USDC")).toBe("1 USDC");
    expect(formatMinorInput("1000000")).toBe("1");
    expect(formatMinorAsset("0", "USDC")).toBe("0 USDC");
    expect(formatMinorInput("abc")).toBe("");
    expect(formatMinorAsset("abc", "USDC")).toBe("abc USDC");
  });
});
