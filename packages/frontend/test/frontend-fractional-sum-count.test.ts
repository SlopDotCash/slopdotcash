import { describe, expect, it } from "vitest";
import { sumOf } from "../src/screens/projects/history.ts";
describe("fractional sum count", () => {
  it("a fractional sum count sums whole entries only", () => {
    expect(sumOf([1n, 2n, 4n], 2.5)).toBe(3n);
    expect(sumOf([1n, 2n, 4n], 3)).toBe(7n);
    expect(sumOf([1n, 2n, 4n], -1)).toBe(0n);
  });
});
