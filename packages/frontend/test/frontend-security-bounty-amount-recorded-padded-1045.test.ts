// spec/frontend/views.md, "A project card shows one reward variant per registry policy, and a paid bounty-only program replaces ordinary work on cards"
import { describe, expect, it } from "vitest";
import { securityBountyAmountLabel, type SecurityBounty } from "../src/kernels/rewardSummary.ts";
const labelOf = (amount: Record<string, unknown>) =>
  securityBountyAmountLabel({ amount } as unknown as Pick<SecurityBounty, "amount">);
describe("security bounty amount recording spelling", () => {
  it("names a padded bounty amount the same as an ordinary one", () => {
    expect(labelOf({ grossMinor: 2_000_000_000n, decimals: 6, asset: { kind: " Token ", symbol: " CREDIT " } })).toBe("2k $CREDIT");
    expect(labelOf({ grossMinor: 1_500_000_000n, decimals: 6, asset: { kind: " Stablecoin ", symbol: " USDC " } })).toBe("1.5k USDC");
    expect(labelOf({ grossMinor: 1_500_000_000n, decimals: 9, asset: { kind: " Native ", symbol: " SOL " } })).toBe("1.5 SOL");
  });
  it("still names an ordinary bounty amount as before", () => {
    expect(labelOf({ grossMinor: 10_000_000_000n, decimals: 6 })).toBe("$10k");
    expect(labelOf({ grossMinor: 2_000_000_000n, decimals: 6, asset: { kind: "token", symbol: "CREDIT" } })).toBe("2k $CREDIT");
    expect(labelOf({ grossMinor: 1_234_567n, decimals: 6 })).toBe("$1.234567");
  });
});
