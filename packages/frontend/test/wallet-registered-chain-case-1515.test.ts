// spec/settlement/contributorAllocation.md, "A timely first wallet confirmation survives replacement"
import { describe, expect, test } from "vitest";
import { walletRegisteredInTime } from "../src/kernels/disposition.ts";

describe("walletRegisteredInTime", () => {
  test("a wallet recorded under a padded or capitalised chain still counts in time", () => {
    const wallets = [{ chain: " Base-Mainnet ", authorized: true, firstAuthorizedAtMs: 1_000 }];
    expect(walletRegisteredInTime(wallets, "base-mainnet", 2_000)).toBe(true);
    expect(walletRegisteredInTime(wallets, " BASE-MAINNET", 2_000)).toBe(true);
  });

  test("another chain, an unauthorized wallet and a late confirmation still do not count", () => {
    expect(walletRegisteredInTime([{ chain: "solana-mainnet", authorized: true, firstAuthorizedAtMs: 1_000 }], "base-mainnet", 2_000)).toBe(false);
    expect(walletRegisteredInTime([{ chain: "base-mainnet", authorized: false, firstAuthorizedAtMs: 1_000 }], "base-mainnet", 2_000)).toBe(false);
    expect(walletRegisteredInTime([{ chain: "base-mainnet", authorized: true, firstAuthorizedAtMs: 2_000 }], "base-mainnet", 2_000)).toBe(false);
  });
});
