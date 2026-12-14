// spec/operations/escrowQualification.md, "Story: Qualify escrow one network at a time with an explicitly approved scope"
import { describe, expect, it } from "vitest";
import { units } from "../src/qualification/escrow/contracts.ts";

describe("units", () => {
  it("refuses a negative count with the same sentinel as a non-integer", () => {
    expect(units(0)).toBe(0n);
    expect(units(7)).toBe(7n);
    expect(units(-1)).toBe(-1n);
    expect(units(-5)).toBe(-1n);
    expect(units(1.5)).toBe(-1n);
    expect(units(Number.NaN)).toBe(-1n);
    expect(units(Number.POSITIVE_INFINITY)).toBe(-1n);
  });
});
