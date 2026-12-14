// spec/frontend/projections.md, "Ordinary public payment rows require finalized evidence and a public account"
import { describe, expect, it } from "vitest";
import { sumOf, totalOf } from "../src/screens/projects/history.ts";

describe("history sum", () => {
  it("sums only a whole in-range count", () => {
    expect(sumOf([1n, 2n, 3n], 2)).toBe(3n);
    expect(sumOf([1n, 2n, 3n], 1.5)).toBe(0n);
    expect(sumOf([1n, 2n, 3n], Number.NaN)).toBe(0n);
    expect(sumOf([1n, 2n, 3n], 99)).toBe(6n);
    expect(totalOf([1n, 2n, 3n])).toBe(6n);
  });
});
