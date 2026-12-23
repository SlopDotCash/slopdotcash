// spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"
import { describe, expect, it } from "vitest";
import { decimalToMinor } from "../src/screens/security/cases/amount.ts";
describe("typed award written with a trailing dot or long leading zeros", () => {
  it("still becomes its exact minor units", () => {
    expect(decimalToMinor("5.", 6)).toBe("5000000");
    expect(decimalToMinor(" 12. ", 2)).toBe("1200");
    expect(decimalToMinor("00000000000000001", 6)).toBe("1000000");
    expect(decimalToMinor("00012.5", 6)).toBe("12500000");
    expect(decimalToMinor("000,001", 6)).toBe("1000000");
  });
  it("still refuses a bare dot, a zero, a sign and an over-long whole part", () => {
    expect(decimalToMinor(".", 6)).toBeUndefined();
    expect(decimalToMinor("0.", 6)).toBeUndefined();
    expect(decimalToMinor("-5.", 6)).toBeUndefined();
    expect(decimalToMinor("10000000000000000", 6)).toBeUndefined();
    expect(decimalToMinor("00010000000000000000", 6)).toBeUndefined();
    expect(decimalToMinor("1.1234567", 6)).toBeUndefined();
  });
  it("still converts an ordinary or grouped amount exactly as before", () => {
    expect(decimalToMinor("12.5", 6)).toBe("12500000");
    expect(decimalToMinor("1,000", 6)).toBe("1000000000");
    expect(decimalToMinor("12,5", 6)).toBeUndefined();
    expect(decimalToMinor("0", 6)).toBeUndefined();
  });
});
