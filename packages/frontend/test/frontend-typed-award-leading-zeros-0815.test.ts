import { describe, expect, it } from "vitest";
import { decimalToMinor } from "../src/screens/security/cases/amount.ts";

describe("typed award amount", () => {
  it("reads an ordinary amount into minor units", () => {
    expect(decimalToMinor("12.5", 6)).toBe("12500000");
    expect(decimalToMinor("1,000", 6)).toBe("1000000000");
  });

  it("reads a leading-zero padded amount by its value", () => {
    expect(decimalToMinor("00000000000000001", 6)).toBe("1000000");
    expect(decimalToMinor("00000000000000001.5", 6)).toBe("1500000");
    expect(decimalToMinor("00000000000000000", 6)).toBeUndefined();
  });

  it("still refuses a genuinely oversized whole part", () => {
    expect(decimalToMinor("12345678901234567", 6)).toBeUndefined();
  });
});
