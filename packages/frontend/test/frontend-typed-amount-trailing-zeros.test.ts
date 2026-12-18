// spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"
import { describe, expect, it } from "vitest";
import { decimalToMinor } from "../src/screens/security/cases/amount.ts";

describe("typed award amount", () => {
  it("reads trailing zeros past the asset decimals as the exact amount", () => {
    expect(decimalToMinor("1.100", 2)).toBe("110");
    expect(decimalToMinor("1.0", 0)).toBe("1");
    expect(decimalToMinor("12.5000000", 6)).toBe("12500000");
  });

  it("does not count leading zeros toward the whole-part bound", () => {
    expect(decimalToMinor("00000000000000001", 6)).toBe("1000000");
    expect(decimalToMinor("0,001", 6)).toBe("1000000");
  });

  it("still refuses precision the asset cannot hold and an over-long whole part", () => {
    expect(decimalToMinor("1.101", 2)).toBeUndefined();
    expect(decimalToMinor("1.1", 0)).toBeUndefined();
    expect(decimalToMinor("12345678901234567", 6)).toBeUndefined();
    expect(decimalToMinor("0.000", 2)).toBeUndefined();
  });
});
