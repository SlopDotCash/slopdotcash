// spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"
import { describe, expect, it } from "vitest";
import { decimalToMinor } from "../src/screens/security/cases/amount.ts";

describe("a typed award amount written with trailing zeros", () => {
  it("reads an amount that is exact at the asset's decimals", () => {
    expect(decimalToMinor("1.500", 2)).toBe("150");
    expect(decimalToMinor("1.5000000", 6)).toBe("1500000");
    expect(decimalToMinor("0.0000010", 6)).toBe("1");
  });

  it("still refuses a fraction that is not exact, and a zero amount", () => {
    expect(decimalToMinor("1.501", 2)).toBeUndefined();
    expect(decimalToMinor("1.1234567", 6)).toBeUndefined();
    expect(decimalToMinor("0.000", 6)).toBeUndefined();
  });

  it("does not count leading zeros toward the whole-part bound", () => {
    expect(decimalToMinor("00000000000000001", 6)).toBe("1000000");
    expect(decimalToMinor("00012.500", 2)).toBe("1250");
    expect(decimalToMinor("12345678901234567", 6)).toBeUndefined();
  });
});
