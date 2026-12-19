// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { defaultStartMonth, formatMinorAsset, formatMinorInput, parseStableDisplayToMinor } from "../src/screens/public/sponsorProgrammeAmounts.ts";

describe("sponsor programme amounts", () => {
  it("does not blank or pad a recorded amount or asset", () => {
    expect(formatMinorAsset(" 1500000 ", " USDC ")).toBe("1.5 USDC");
    expect(formatMinorAsset(" ", "USDC")).toBe("— USDC");
    expect(formatMinorAsset("1500000", " ")).toBe("1.5");
    expect(formatMinorInput(" 1500000 ")).toBe("1.5");
  });

  it("reads a bare fractional amount as the same minor units", () => {
    expect(parseStableDisplayToMinor(".5")).toBe("500000");
    expect(parseStableDisplayToMinor("1.5")).toBe("1500000");
  });

  it("does not invent a start month from an impossible time", () => {
    expect(defaultStartMonth(Number.NaN)).toBe("");
    expect(defaultStartMonth(Date.UTC(999, 0, 1))).toBe("0999-01");
    expect(defaultStartMonth(Date.UTC(2026, 11, 1))).toBe("2026-12");
  });
});
