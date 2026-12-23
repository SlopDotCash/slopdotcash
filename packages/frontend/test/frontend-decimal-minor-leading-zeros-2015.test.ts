// spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"
import { describe, expect, it } from "vitest";
import { decimalToMinor } from "../src/screens/security/cases/amount.ts";
describe("award amount typed with leading zeros", () => {
  it("converts a small amount padded with leading zeros", () => {
    expect(decimalToMinor("00000000000000001", 6)).toBe("1000000");
    expect(decimalToMinor("00000000000000000.000001", 6)).toBe("1");
    expect(decimalToMinor("00,000,000,000,000,001", 6)).toBe("1000000");
  });
  it("still converts an ordinary amount and refuses an oversized or zero one", () => {
    expect(decimalToMinor("12.5", 6)).toBe("12500000");
    expect(decimalToMinor("12345678901234567", 6)).toBeUndefined();
    expect(decimalToMinor("000", 6)).toBeUndefined();
    expect(decimalToMinor("0.0", 6)).toBeUndefined();
  });
});
