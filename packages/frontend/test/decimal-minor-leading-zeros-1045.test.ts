// spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"
import { describe, expect, it } from "vitest";
import { decimalToMinor } from "../src/screens/security/cases/amount.ts";

describe("decimalToMinor", () => {
  it("converts typed amounts as before", () => {
    expect(decimalToMinor("1.5", 6)).toBe("1500000");
    expect(decimalToMinor("1,234.25", 2)).toBe("123425");
    expect(decimalToMinor("0", 6)).toBeUndefined();
    expect(decimalToMinor("1.234", 2)).toBeUndefined();
  });

  it("does not count leading zeros toward the whole-part length limit", () => {
    expect(decimalToMinor("00000000000000001", 6)).toBe("1000000");
    expect(decimalToMinor("00000000000000001.5", 6)).toBe("1500000");
    expect(decimalToMinor("0,000,000,000,000,001", 6)).toBe("1000000");
  });

  it("still refuses a whole part with too many significant digits", () => {
    expect(decimalToMinor("12345678901234567", 6)).toBeUndefined();
    expect(decimalToMinor("00012345678901234567", 6)).toBeUndefined();
  });
});
