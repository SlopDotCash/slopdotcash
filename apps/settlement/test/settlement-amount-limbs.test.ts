// spec/settlement/money.md, "Every amount contains only integer limbs from zero through 999"
import { describe, expect, it } from "vitest";
import { fromAmount, toAmount } from "../src/kernels/amounts.ts";

const citation = 'spec/settlement/money.md, "Every amount contains only integer limbs from zero through 999"';

describe("amount limbs", () => {
  it(`reads back the limbs toAmount writes (${citation})`, () => {
    expect(fromAmount([0])).toBe(0n);
    expect(fromAmount([999, 999])).toBe(999_999n);
    expect(fromAmount(toAmount(1_234_567n))).toBe(1_234_567n);
  });

  it(`refuses a limb outside zero through 999 instead of aliasing another amount (${citation})`, () => {
    for (const amount of [[1000], [0, 1000], [-1], [1.5], [Number.NaN]]) {
      expect(() => fromAmount(amount)).toThrow(RangeError);
    }
  });
});
