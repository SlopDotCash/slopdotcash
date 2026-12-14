// spec/operations/escrowQualification.md, "Each new attempt passes current checks, fits the remaining budget, and binds the exact scoped operation"
import { describe, expect, it } from "vitest";
import { wordValue } from "../src/qualification/escrow/contracts.ts";

describe("wordValue hex case", () => {
  it("reads an escrow word spelled in any hex case", () => {
    expect(wordValue("0xab")).toBe(171n);
    expect(wordValue("0xAB")).toBe(171n);
    expect(wordValue("0Xab")).toBe(171n);
    expect(wordValue("0XAB")).toBe(171n);
    expect(wordValue(`0x${"F".repeat(64)}`)).toBe(2n ** 256n - 1n);
  });

  it("still refuses a word without the prefix, empty, or wider than 32 bytes", () => {
    expect(wordValue("ab")).toBe(-1n);
    expect(wordValue("0x")).toBe(-1n);
    expect(wordValue(`0x${"f".repeat(65)}`)).toBe(-1n);
    expect(wordValue("0xzz")).toBe(-1n);
  });
});
