import { describe, expect, it } from "vitest";
import { decimalToMinor } from "../src/screens/security/cases/amount.ts";

describe("decimalToMinor", () => {
  it("accepts a small amount padded with leading zeros", () => {
    expect(decimalToMinor("00000000000000001.5", 6)).toBe("1500000");
  });
  it("still refuses a genuinely long whole part", () => {
    expect(decimalToMinor("12345678901234567", 6)).toBeUndefined();
    expect(decimalToMinor("1.5", 6)).toBe("1500000");
  });
});
