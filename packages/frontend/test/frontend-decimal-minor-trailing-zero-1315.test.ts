// spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"
import { describe, expect, it } from "vitest";
import { decimalToMinor } from "../src/screens/security/cases/amount.ts";

describe("decimalToMinor with extra fraction digits", () => {
  it("converts an amount whose extra fraction digits are only zeros", () => {
    expect(decimalToMinor("1.100", 2)).toBe("110");
    expect(decimalToMinor("1.000", 0)).toBe("1");
    expect(decimalToMinor("0.5000", 2)).toBe("50");
  });

  it("still converts an amount within the asset's decimals", () => {
    expect(decimalToMinor("1.10", 2)).toBe("110");
    expect(decimalToMinor("2", 6)).toBe("2000000");
  });

  it("still refuses a fraction that is not exact at the asset's decimals", () => {
    expect(decimalToMinor("1.101", 2)).toBeUndefined();
    expect(decimalToMinor("1.001", 2)).toBeUndefined();
    expect(decimalToMinor("0.000", 2)).toBeUndefined();
  });
});
