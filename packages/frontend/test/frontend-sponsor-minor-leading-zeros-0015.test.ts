// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { formatMinorAsset, formatMinorInput } from "../src/screens/public/sponsorProgrammeAmounts.ts";

describe("sponsor minor amounts with leading zeros", () => {
  it("reads the amount by its value", () => {
    expect(formatMinorAsset("001500000", "USDC")).toBe("1.5 USDC");
    expect(formatMinorInput("0001000000")).toBe("1");
    expect(formatMinorAsset("000", "USDC")).toBe("0 USDC");
  });

  it("still refuses a non-digit amount", () => {
    expect(formatMinorInput("abc")).toBe("");
    expect(formatMinorAsset("1.5", "USDC")).toBe("1.5 USDC");
  });
});
