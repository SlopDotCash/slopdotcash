// spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"
import { describe, expect, it } from "vitest";
import { decimalToMinor } from "../src/screens/security/cases/amount.ts";

describe("typed award amount", () => {
  it("refuses a minor amount past the uint128 award bound", () => {
    expect(decimalToMinor("12.5", 6)).toBe("12500000");
    expect(decimalToMinor("1", 36)).toBe("1000000000000000000000000000000000000");
    expect(decimalToMinor("9999999999999999", 36)).toBeUndefined();
    expect(decimalToMinor("3402823669209384.63463374607431768211455", 23)).toBe(
      "340282366920938463463374607431768211455",
    );
    expect(decimalToMinor("3402823669209384.63463374607431768211456", 23)).toBeUndefined();
  });
});
