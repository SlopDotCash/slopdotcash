import { describe, expect, it } from "vitest";
import { decimalToMinor } from "../src/screens/security/cases/amount.ts";

describe("a security amount fraction of trailing zeros", () => {
  it("fits its decimals exactly", () => {
    expect(decimalToMinor("1.500", 2)).toBe("150");
    expect(decimalToMinor("2.50", 2)).toBe("250");
    expect(decimalToMinor("1.000", 0)).toBe("1");
  });
  it("still refuses a fraction that does not fit and a zero amount", () => {
    expect(decimalToMinor("1.501", 2)).toBeUndefined();
    expect(decimalToMinor("0.000", 2)).toBeUndefined();
  });
});
