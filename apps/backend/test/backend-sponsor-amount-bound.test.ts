// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { addMinor, parseNonNegativeMinor, parsePositiveMinor } from "../src/sponsors/amounts.ts";

describe("sponsor minor amounts", () => {
  it("reads amounts inside the programme bound", () => {
    expect(parseNonNegativeMinor("0")).toBe(0n);
    expect(parseNonNegativeMinor("12345")).toBe(12345n);
    expect(addMinor("5", 7n)).toBe("12");
  });

  it("refuses an amount past the bound the positive parser enforces", () => {
    const past = ((1n << 128n)).toString();
    expect(parsePositiveMinor(past)).toBeUndefined();
    expect(parseNonNegativeMinor(past)).toBe(0n);
    expect(parseNonNegativeMinor("9".repeat(50))).toBe(0n);
    expect(addMinor("9".repeat(50), 1n)).toBe("1");
  });
});
