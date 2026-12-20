import { assert, describe, it } from "@effect/vitest";
import { withinBudget } from "../src/kernels/budget.ts";

describe("withinBudget negative amounts", () => {
  it("refuses a negative maximum, committed total or limit instead of fitting under it", () => {
    assert.strictEqual(withinBudget(-1n, 0n, 10n, 10n), false);
    assert.strictEqual(withinBudget(1n, -5n, 10n, 10n), false);
    assert.strictEqual(withinBudget(-5n, -5n, -1n, -1n), false);
    assert.strictEqual(withinBudget(10n, 10n, 10n, 10n), true);
    assert.strictEqual(withinBudget(11n, 0n, 10n, 10n), false);
  });
});
