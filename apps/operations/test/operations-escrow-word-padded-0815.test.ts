// spec/operations/escrowQualification.md, "Each new attempt passes current checks, fits the remaining budget, and binds the exact scoped operation"
import { describe, expect, it } from "vitest";
import { chainIdOf, wordValue } from "../src/qualification/escrow/contracts.ts";

describe("escrow words", () => {
  it("reads a padded word and chain identity as their values", () => {
    expect(wordValue(" 0x10 ")).toBe(16n);
    expect(wordValue(" 0x ")).toBe(-1n);
    expect(wordValue("  ")).toBe(-1n);
    expect(chainIdOf(" 4663 ")).toBe(4663n);
    expect(chainIdOf(" 04663 ")).toBe(0n);
    expect(chainIdOf("  ")).toBe(0n);
  });
});
