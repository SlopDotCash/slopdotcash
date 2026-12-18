// spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"
import { describe, expect, it } from "vitest";
import { decimalToMinor } from "../src/screens/security/cases/amount.ts";

describe("typed award amount", () => {
  it("reads trailing fraction zeros at the exact value", () => {
    expect(decimalToMinor("1.5000000", 6)).toBe("1500000");
    expect(decimalToMinor("0.0000010", 6)).toBe("1");
    expect(decimalToMinor("1.0", 0)).toBe("1");
    expect(decimalToMinor("2.500", 2)).toBe("250");
  });

  it("still refuses a fraction that is not exact in the asset decimals", () => {
    expect(decimalToMinor("1.1234567", 6)).toBeUndefined();
    expect(decimalToMinor("1.5", 0)).toBeUndefined();
    expect(decimalToMinor("0.0", 6)).toBeUndefined();
  });
});
