import { describe, expect, it } from "vitest";
import { formatMinorAsset } from "../src/screens/public/sponsorProgrammeAmounts.ts";

describe("formatMinorAsset with a blank or padded symbol", () => {
  it("shows just the amount for a blank symbol and trims a padded one", () => {
    expect(formatMinorAsset("1500000", "  ")).toBe("1.5");
    expect(formatMinorAsset("1500000", " USDC ")).toBe("1.5 USDC");
  });

  it("still appends an ordinary symbol", () => {
    expect(formatMinorAsset("1500000", "USDC")).toBe("1.5 USDC");
  });
});
