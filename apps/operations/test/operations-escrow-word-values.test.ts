// spec/operations/escrowQualification.md, "Each new attempt passes current checks, fits the remaining budget, and binds the exact scoped operation"
import { describe, expect, it } from "vitest";
import { chainIdOf, units, wordValue } from "../src/qualification/escrow/contracts.ts";

describe("escrow word values", () => {
  it("keeps units, words and chain ids inside their unsigned ranges", () => {
    expect(units(-5)).toBe(-1n);
    expect(units(0)).toBe(0n);
    expect(units(7)).toBe(7n);
    expect(wordValue("0xAB")).toBe(171n);
    expect(wordValue("0xab")).toBe(171n);
    expect(wordValue("0x")).toBe(-1n);
    expect(chainIdOf("8453")).toBe(8453n);
    expect(chainIdOf("18446744073709551615")).toBe(18446744073709551615n);
    expect(chainIdOf("99999999999999999999")).toBe(0n);
  });
});
