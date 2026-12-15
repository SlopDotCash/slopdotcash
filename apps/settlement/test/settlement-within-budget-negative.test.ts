// spec/settlement/keeperLifecycle.md, "Native fee liability and nonce become durable with the exact signed bytes"
import { describe, expect, it } from "vitest";
import { withinBudget } from "../src/kernels/budget.ts";

describe("withinBudget negative amounts", () => {
  it("does not fit a negative maximum or committed amount", () => {
    expect(withinBudget(-5n, 0n, 10n, 10n)).toBe(false);
    expect(withinBudget(0n, -1n, 10n, 10n)).toBe(false);
  });
  it("keeps ordinary and zero budgets unchanged", () => {
    expect(withinBudget(5n, 5n, 10n, 10n)).toBe(true);
    expect(withinBudget(0n, 0n, 0n, 0n)).toBe(true);
    expect(withinBudget(11n, 0n, 10n, 10n)).toBe(false);
  });
});
