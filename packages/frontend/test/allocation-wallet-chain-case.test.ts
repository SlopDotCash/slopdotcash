// spec/settlement/contributorAllocation.md, "A timely first wallet confirmation survives replacement"
import { describe, expect, it } from "vitest";
import { walletRegisteredInTime } from "../src/kernels/disposition.ts";

describe("walletRegisteredInTime", () => {
  it("a wallet recorded under a padded or capitalised chain is registered in time", () => {
    const wallets = [{ chain: " Base-Mainnet ", authorized: true, firstAuthorizedAtMs: 100 }];
    expect(walletRegisteredInTime(wallets, "base-mainnet", 200)).toBe(true);
    expect(walletRegisteredInTime(wallets, " BASE-MAINNET ", 200)).toBe(true);
    expect(walletRegisteredInTime(wallets, "solana-mainnet", 200)).toBe(false);
  });
});
