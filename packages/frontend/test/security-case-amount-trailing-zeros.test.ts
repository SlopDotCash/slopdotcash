// spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"
import { describe, expect, it } from "vitest";
import { decimalToMinor } from "../src/screens/security/cases/amount.ts";

describe("decimalToMinor trailing zeros", () => {
  it("reads an exact amount typed with trailing zeros past the decimals", () => {
    expect(decimalToMinor("1.5000000", 6)).toBe("1500000");
    expect(decimalToMinor("2.000", 0)).toBe("2");
  });

  it("still refuses a non-zero digit past the decimals", () => {
    expect(decimalToMinor("1.5000001", 6)).toBeUndefined();
    expect(decimalToMinor("1.1", 0)).toBeUndefined();
  });
});
