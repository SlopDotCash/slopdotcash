// spec/backend/sponsorProgrammes.md, "A programme binds its sponsor, project, months, fee rate, rules digest, and signed terms"
import { describe, expect, it } from "vitest";
import { addMinor, availableMinor, parseNonNegativeMinor } from "../src/sponsors/amounts.ts";

describe("sponsor programme stored amounts", () => {
  it("refuses a malformed stored amount instead of reading it as zero", () => {
    expect(() => parseNonNegativeMinor("12x")).toThrow(RangeError);
    expect(() => availableMinor("100", "12x", "0", "0")).toThrow(RangeError);
    expect(() => addMinor("9x", 5n)).toThrow(RangeError);
  });

  it("still reads canonical stored amounts", () => {
    expect(parseNonNegativeMinor("0")).toBe(0n);
    expect(availableMinor("100", "30", "10", "5")).toBe(55n);
    expect(addMinor("100", 5n)).toBe("105");
  });
});
