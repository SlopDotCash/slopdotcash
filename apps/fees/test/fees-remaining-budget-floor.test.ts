import { describe, expect, it } from "vitest";
import { remainingBudget } from "../src/kernels/arithmetic.ts";
describe("remaining budget floor", () => {
  it("a spent budget has no negative remainder", () => {
    expect(remainingBudget(100n, 150n, 100n, 0n)).toBe(0n);
    expect(remainingBudget(100n, 60n, 100n, 90n)).toBe(10n);
  });
});
