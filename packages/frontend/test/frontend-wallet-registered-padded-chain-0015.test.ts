// spec/settlement/contributorAllocation.md, "A timely first wallet confirmation survives replacement"
import { describe, expect, it } from "vitest";
import { type AllocationWallet, walletRegisteredInTime } from "../src/kernels/disposition.ts";
const wallet = (change: Partial<AllocationWallet>): AllocationWallet => ({ chain: "base", authorized: true, firstAuthorizedAtMs: 1000, ...change });
describe("wallet registered on a padded or capitalised chain", () => {
  it("still counts as registered in time", () => {
    expect(walletRegisteredInTime([wallet({})], "base", 2000)).toBe(true);
    expect(walletRegisteredInTime([wallet({ chain: " Base " })], "base", 2000)).toBe(true);
    expect(walletRegisteredInTime([wallet({ chain: "BASE" })], " base ", 2000)).toBe(true);
    expect(walletRegisteredInTime([wallet({ chain: "\tbase\n" })], "BASE", 2000)).toBe(true);
  });
  it("still does not count another chain, an unauthorised wallet or a late confirmation", () => {
    expect(walletRegisteredInTime([wallet({ chain: " solana " })], "base", 2000)).toBe(false);
    expect(walletRegisteredInTime([wallet({ authorized: false })], "base", 2000)).toBe(false);
    expect(walletRegisteredInTime([wallet({ firstAuthorizedAtMs: 2000 })], "base", 2000)).toBe(false);
    expect(walletRegisteredInTime([], "base", 2000)).toBe(false);
  });
});
