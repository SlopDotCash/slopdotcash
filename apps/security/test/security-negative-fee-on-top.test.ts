import { describe, expect, it } from "vitest";
import { feeOnTop } from "../src/terms/kernel.ts";
describe("negative fee on top", () => {
  it("no award carries no fee on top", () => {
    expect(feeOnTop(0n)).toBe(0n);
    expect(feeOnTop(-100n)).toBe(0n);
    expect(feeOnTop(10000n)).toBeGreaterThan(0n);
    expect(feeOnTop(10000n)).toBeLessThanOrEqual(10000n);
  });
});
