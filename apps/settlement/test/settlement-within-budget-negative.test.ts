// spec/settlement/keeperLifecycle.md, "Native fee liability and nonce become durable with the exact signed bytes"
import { describe, expect, it } from "vitest";
import { withinBudget } from "../src/kernels/budget.ts";

describe("budget bounds", () => {
  it("reads a negative maximum or committed amount as outside the budget", () => {
    expect(withinBudget(-1n, 0n, 10n, 10n)).toBe(false);
    expect(withinBudget(0n, -1n, 10n, 10n)).toBe(false);
  });
  it("still reads amounts inside the caps as within the budget", () => {
    expect(withinBudget(0n, 0n, 10n, 10n)).toBe(true);
    expect(withinBudget(10n, 10n, 10n, 10n)).toBe(true);
    expect(withinBudget(11n, 0n, 10n, 10n)).toBe(false);
  });
});
