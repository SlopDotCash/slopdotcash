// spec/settlement/keeperLifecycle.md, "Native fee liability and nonce become durable with the exact signed bytes"
import { describe, expect, it } from "vitest";
import { withinBudget } from "../src/kernels/budget.ts";
describe("budget negative", () => {
  it("a negative maximum or committed amount is within no budget", () => {
    expect(withinBudget(-1n, 0n, 10n, 10n)).toBe(false);
    expect(withinBudget(5n, -1n, 10n, 10n)).toBe(false);
  });
  it("amounts inside the budget still read within", () => {
    expect(withinBudget(5n, 5n, 10n, 10n)).toBe(true);
    expect(withinBudget(11n, 5n, 10n, 10n)).toBe(false);
  });
});
