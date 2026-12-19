// spec/settlement/keeperLifecycle.md, "Native fee liability and nonce become durable with the exact signed bytes"
import { describe, expect, it } from "vitest";
import { withinBudget } from "../src/kernels/budget.ts";

describe("keeper budget fit", () => {
  it("fits an amount at or under both ceilings", () => {
    expect(withinBudget(5n, 7n, 5n, 7n)).toBe(true);
    expect(withinBudget(6n, 7n, 5n, 7n)).toBe(false);
    expect(withinBudget(5n, 8n, 5n, 7n)).toBe(false);
  });

  it("never fits a negative maximum or committed total", () => {
    expect(withinBudget(-1n, -1n, 0n, 0n)).toBe(false);
    expect(withinBudget(-1n, 0n, 5n, 7n)).toBe(false);
    expect(withinBudget(0n, -1n, 5n, 7n)).toBe(false);
  });
});
