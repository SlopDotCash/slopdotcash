// spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"
import { describe, expect, it } from "vitest";
import { decimalToMinor } from "../src/screens/security/cases/amount.ts";

describe("typed award amount", () => {
  it("reads leading zeros as the amount they spell", () => {
    expect(decimalToMinor("00000000000000001", 6)).toBe("1000000");
    expect(decimalToMinor("00012.5", 6)).toBe("12500000");
  });
  it("still refuses a whole part that is genuinely too large", () => {
    expect(decimalToMinor("12345678901234567", 6)).toBeUndefined();
    expect(decimalToMinor("0.000001", 6)).toBe("1");
  });
});
