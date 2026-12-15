// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { addMinor, availableMinor, parseNonNegativeMinor } from "../src/sponsors/amounts.ts";

describe("sponsor programme minor amount reading", () => {
  it("reads a stored amount with leading zeros at its value", () => {
    expect(parseNonNegativeMinor("00100")).toBe(100n);
    expect(addMinor("00100", 1n)).toBe("101");
    expect(availableMinor("00100", "00040", "0", "0")).toBe(60n);
  });

  it("keeps plain amounts and refuses malformed ones as zero", () => {
    expect(parseNonNegativeMinor("0")).toBe(0n);
    expect(parseNonNegativeMinor("100")).toBe(100n);
    expect(parseNonNegativeMinor("-5")).toBe(0n);
    expect(parseNonNegativeMinor("1.5")).toBe(0n);
    expect(parseNonNegativeMinor("")).toBe(0n);
  });
});
