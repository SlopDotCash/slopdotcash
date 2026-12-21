// spec/settlement/contributorAllocation.md, "A timely first wallet confirmation survives replacement"
import { describe, expect, it } from "vitest";
import { walletRegisteredInTime } from "../src/kernels/disposition.ts";

describe("wallet registered in time chain spelling", () => {
  it("counts a timely wallet whose chain is capitalised or padded", () => {
    const wallets = [{ chain: " Base ", authorized: true, firstAuthorizedAtMs: 100 }];
    expect(walletRegisteredInTime(wallets, "base", 200)).toBe(true);
    expect(walletRegisteredInTime(wallets, " BASE ", 200)).toBe(true);
  });

  it("still refuses a late, unauthorized or blank-chain wallet", () => {
    expect(walletRegisteredInTime([{ chain: "base", authorized: true, firstAuthorizedAtMs: 200 }], "base", 200)).toBe(false);
    expect(walletRegisteredInTime([{ chain: "base", authorized: false, firstAuthorizedAtMs: 100 }], "base", 200)).toBe(false);
    expect(walletRegisteredInTime([{ chain: " ", authorized: true, firstAuthorizedAtMs: 100 }], " ", 200)).toBe(false);
  });
});
