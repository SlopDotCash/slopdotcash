// spec/security/cases.md, "An award commits only under paid terms, eligibility and project clearance"
import { describe, expect, it } from "vitest";
import { decimalToMinor } from "../src/screens/security/cases/amount.ts";

describe("typed award amount", () => {
  it("reads an amount whose whole part is padded with leading zeros", () => {
    expect(decimalToMinor("00000000000000001", 6)).toBe("1000000");
    expect(decimalToMinor("0,001", 6)).toBe("1000000");
  });

  it("still refuses a genuinely long amount and reads an ordinary one", () => {
    expect(decimalToMinor("00012345678901234567", 6)).toBeUndefined();
    expect(decimalToMinor("12.5", 6)).toBe("12500000");
  });
});
