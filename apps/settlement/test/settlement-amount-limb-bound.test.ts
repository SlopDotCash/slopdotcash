// spec/settlement/money.md, "Every amount contains only integer limbs from zero through 999"
import { describe, expect, it } from "vitest";
import { fromAmount } from "../src/kernels/amounts.ts";

describe("amount limbs", () => {
  it("refuses an amount limb past its bound", () => {
    expect(() => fromAmount([1000])).toThrow(RangeError);
    expect(() => fromAmount([-1])).toThrow(RangeError);
    expect(() => fromAmount([1, 1000])).toThrow(RangeError);
    expect(() => fromAmount([1.5])).toThrow(RangeError);
    expect(fromAmount([999, 999])).toBe(999999n);
    expect(fromAmount([])).toBe(0n);
  });
});
