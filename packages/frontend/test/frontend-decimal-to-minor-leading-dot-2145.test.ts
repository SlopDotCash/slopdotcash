// spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"
import { describe, expect, it } from "vitest";
import { decimalToMinor } from "../src/screens/security/cases/amount.ts";
describe("typed award written with a leading dot", () => {
  it("still becomes its exact minor units", () => {
    expect(decimalToMinor(".5", 6)).toBe("500000");
    expect(decimalToMinor(" .25 ", 2)).toBe("25");
    expect(decimalToMinor(".000001", 6)).toBe("1");
  });
  it("still refuses a bare dot, a zero, a sign and an over-precise fraction", () => {
    expect(decimalToMinor(".", 6)).toBeUndefined();
    expect(decimalToMinor(".0", 6)).toBeUndefined();
    expect(decimalToMinor("-.5", 6)).toBeUndefined();
    expect(decimalToMinor(".5", 0)).toBeUndefined();
    expect(decimalToMinor(".1234567", 6)).toBeUndefined();
  });
  it("still converts an ordinary or grouped amount exactly as before", () => {
    expect(decimalToMinor("12.5", 6)).toBe("12500000");
    expect(decimalToMinor("0.5", 6)).toBe("500000");
    expect(decimalToMinor("1,000", 6)).toBe("1000000000");
    expect(decimalToMinor("12,5", 6)).toBeUndefined();
    expect(decimalToMinor("0", 6)).toBeUndefined();
  });
});
