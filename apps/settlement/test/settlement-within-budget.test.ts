// spec/settlement/keeperLifecycle.md, "Native fee liability and nonce become durable with the exact signed bytes"
import { describe, expect, it } from "vitest";
import { withinBudget } from "../src/kernels/budget.ts";

describe("within budget", () => {
  it("rejects negative budgets and commitments", () => {
    expect(withinBudget(-5n, -10n, -1n, -1n)).toBe(false);
    expect(withinBudget(5n, -1n, 10n, 10n)).toBe(false);
    expect(withinBudget(5n, 5n, 10n, 10n)).toBe(true);
    expect(withinBudget(11n, 5n, 10n, 10n)).toBe(false);
  });
});
