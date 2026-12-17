// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { formatMinorAsset, formatMinorInput } from "../src/screens/public/sponsorProgrammeAmounts.ts";

describe("sponsor programme minor whitespace", () => {
  it("formats minor units spelled with surrounding whitespace as the same amount", () => {
    expect(formatMinorInput("  1234500\n")).toBe("1.2345");
    expect(formatMinorInput("1234500")).toBe("1.2345");
    expect(formatMinorAsset("  1234500\n", "USDC")).toBe("1.2345 USDC");
    expect(formatMinorInput("   ")).toBe("");
    expect(formatMinorInput(" 12x ")).toBe("");
  });
});
