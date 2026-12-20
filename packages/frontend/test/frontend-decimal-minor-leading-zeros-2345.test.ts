// spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"
import { describe, expect, it } from "vitest";
import { decimalToMinor } from "../src/screens/security/cases/amount.ts";

describe("decimalToMinor leading zeros", () => {
  it("reads a small amount written with many leading zeros", () => {
    expect(decimalToMinor("00000000000000001", 6)).toBe("1000000");
    expect(decimalToMinor("00000000000000000.5", 6)).toBe("500000");
  });

  it("still refuses more than sixteen significant whole digits", () => {
    expect(decimalToMinor("12345678901234567", 6)).toBeUndefined();
    expect(decimalToMinor("12,345,678,901,234,567", 6)).toBeUndefined();
  });
});
