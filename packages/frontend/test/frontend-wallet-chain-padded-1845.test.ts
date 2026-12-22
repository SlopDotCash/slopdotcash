// spec/settlement/contributorAllocation.md, "A timely first wallet confirmation survives replacement"
import { describe, expect, it } from "vitest";
import { walletRegisteredInTime } from "../src/kernels/disposition.ts";

describe("wallet chain recording spelling", () => {
  it("counts a padded wallet chain the same as an ordinary one", () => {
    const wallets = [{ chain: " Base ", authorized: true, firstAuthorizedAtMs: 100 }];
    expect(walletRegisteredInTime(wallets, " base ", 200)).toBe(true);
    expect(walletRegisteredInTime(wallets, "BASE", 200)).toBe(true);
    expect(walletRegisteredInTime(wallets, "solana", 200)).toBe(false);
    expect(walletRegisteredInTime(wallets, " base ", 100)).toBe(false);
    expect(walletRegisteredInTime([{ chain: " Base ", authorized: false, firstAuthorizedAtMs: 100 }], "base", 200)).toBe(false);
  });
});
