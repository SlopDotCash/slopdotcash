// spec/settlement/contributorAllocation.md, "A timely first wallet confirmation survives replacement"
import { describe, expect, it } from "vitest";
import { walletRegisteredInTime } from "../src/kernels/disposition.ts";

describe("disposition wallet recording spelling", () => {
  it("counts a padded wallet chain the same as an ordinary one", () => {
    const wallets = [{ chain: " Base_Mainnet ", authorized: true, firstAuthorizedAtMs: 1000 }];
    expect(walletRegisteredInTime(wallets, " base-mainnet ", 2000)).toBe(true);
    expect(walletRegisteredInTime(wallets, "BASE MAINNET", 2000)).toBe(true);
    expect(walletRegisteredInTime([{ chain: " ", authorized: true, firstAuthorizedAtMs: 1000 }], " ", 2000)).toBe(false);
  });

  it("still counts an ordinary wallet as before", () => {
    const wallets = [{ chain: "base-mainnet", authorized: true, firstAuthorizedAtMs: 1000 }];
    expect(walletRegisteredInTime(wallets, "base-mainnet", 2000)).toBe(true);
    expect(walletRegisteredInTime(wallets, "solana-mainnet", 2000)).toBe(false);
    expect(walletRegisteredInTime(wallets, "base-mainnet", 1000)).toBe(false);
    expect(walletRegisteredInTime([{ chain: "base-mainnet", authorized: false, firstAuthorizedAtMs: 1000 }], "base-mainnet", 2000)).toBe(false);
  });
});
