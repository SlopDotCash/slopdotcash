// spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"
import { describe, expect, it } from "vitest";
import { decimalToMinor } from "../src/screens/security/cases/amount.ts";

describe("typed security award amount", () => {
  it("reads an amount exact past the asset decimals at its value", () => {
    expect(decimalToMinor("1.100", 2)).toBe("110");
    expect(decimalToMinor("2.5000", 2)).toBe("250");
    expect(decimalToMinor("3.000", 0)).toBe("3");
    expect(decimalToMinor("1.101", 2)).toBeUndefined();
    expect(decimalToMinor("1.10", 2)).toBe("110");
  });
});
