// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { securityBountyAmountLabel } from "../src/kernels/rewardSummary.ts";

describe("security bounty amount label", () => {
  it("compacts an amount with a fraction like a whole amount", () => {
    expect(securityBountyAmountLabel({ amount: { grossMinor: 1234560000n, decimals: 6 } })).toBe("$1.23k");
  });
  it("still compacts an ordinary whole amount", () => {
    expect(securityBountyAmountLabel({ amount: { grossMinor: 1234000000n, decimals: 6 } })).toBe("$1.23k");
  });
});
