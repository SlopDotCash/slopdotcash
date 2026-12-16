// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { securityBountyAmountLabel } from "../src/kernels/rewardSummary.ts";

describe("securityBountyAmountLabel", () => {
  it("compacts an amount with a fraction like a whole amount", () => {
    expect(securityBountyAmountLabel({ amount: { grossMinor: 1_234_500_000n, decimals: 6 } })).toBe("$1.23k");
    expect(securityBountyAmountLabel({ amount: { grossMinor: 1_234_000_000n, decimals: 6 } })).toBe("$1.23k");
  });
});
