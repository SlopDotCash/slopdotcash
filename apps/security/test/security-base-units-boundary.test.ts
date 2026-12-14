// spec/security/terms.md, "Paid terms carry their split, funding policy, eligibility class and asset"
import { describe, expect, it } from "vitest";
import { formatBaseUnits } from "../src/program/amounts.ts";

describe("formatBaseUnits", () => {
  it("formats a base-unit amount at its decimals", () => {
    expect(formatBaseUnits("1234567", 6)).toBe("1.234567");
    expect(formatBaseUnits("0", 6)).toBe("0");
    expect(formatBaseUnits("340282366920938463463374607431768211455", 0)).toContain("340,282,366");
  });

  it("refuses an amount past the unsigned 128-bit base-unit bound", () => {
    expect(formatBaseUnits("340282366920938463463374607431768211456", 0)).toBeUndefined();
    expect(formatBaseUnits("9".repeat(100), 6)).toBeUndefined();
  });
});
