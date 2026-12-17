// spec/settlement/contributorAllocation.md, "A timely first wallet confirmation survives replacement"
import { describe, expect, it } from "vitest";
import { walletRegisteredInTime } from "../src/kernels/disposition.ts";

const wallets = [{ chain: "solana", authorized: true, firstAuthorizedAtMs: 100 }];

describe("walletRegisteredInTime whitespace", () => {
  it("counts a chain spelled with surrounding whitespace", () => {
    expect(walletRegisteredInTime(wallets, " solana\n", 200)).toBe(true);
    expect(walletRegisteredInTime(wallets, "solana", 200)).toBe(true);
  });
  it("still refuses another chain and a late wallet", () => {
    expect(walletRegisteredInTime(wallets, " base ", 200)).toBe(false);
    expect(walletRegisteredInTime(wallets, " solana ", 100)).toBe(false);
    expect(walletRegisteredInTime(wallets, "   ", 200)).toBe(false);
  });
});
