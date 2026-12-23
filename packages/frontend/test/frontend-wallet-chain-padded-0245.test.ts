// spec/settlement/contributorAllocation.md, "A timely first wallet confirmation survives replacement"
import { describe, expect, it } from "vitest";
import { walletRegisteredInTime } from "../src/kernels/disposition.ts";
describe("wallet chain recorded padded", () => {
  it("still counts as registered in time", () => {
    expect(walletRegisteredInTime([{ chain: " Base ", authorized: true, firstAuthorizedAtMs: 999 }], "base", 1000)).toBe(true);
    expect(walletRegisteredInTime([{ chain: "base", authorized: true, firstAuthorizedAtMs: 999 }], "\tBASE\n", 1000)).toBe(true);
    expect(walletRegisteredInTime([{ chain: "solana", authorized: true, firstAuthorizedAtMs: 999 }], " Solana ", 1000)).toBe(true);
  });
  it("still does not count another chain, an unauthorized or a late wallet", () => {
    expect(walletRegisteredInTime([{ chain: " Solana ", authorized: true, firstAuthorizedAtMs: 999 }], "base", 1000)).toBe(false);
    expect(walletRegisteredInTime([{ chain: " Base ", authorized: false, firstAuthorizedAtMs: 999 }], "base", 1000)).toBe(false);
    expect(walletRegisteredInTime([{ chain: " Base ", authorized: true, firstAuthorizedAtMs: 1000 }], "base", 1000)).toBe(false);
    expect(walletRegisteredInTime([{ chain: "   ", authorized: true, firstAuthorizedAtMs: 999 }], "base", 1000)).toBe(false);
    expect(walletRegisteredInTime([], " base ", 1000)).toBe(false);
  });
});
