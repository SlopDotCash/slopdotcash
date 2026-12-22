// spec/settlement/contributorAllocation.md, "A timely first wallet confirmation survives replacement"
import { describe, expect, it } from "vitest";
import { walletRegisteredInTime } from "../src/kernels/disposition.ts";

describe("wallet chain recording spelling", () => {
  it("names a padded wallet chain the same as an ordinary one", () => {
    const wallets = [{ chain: " Base ", authorized: true, firstAuthorizedAtMs: 100 }];
    expect(walletRegisteredInTime(wallets, "base", 200)).toBe(true);
    expect(walletRegisteredInTime([{ chain: "base", authorized: true, firstAuthorizedAtMs: 100 }], " Base ", 200)).toBe(true);
  });

  it("still names an ordinary wallet chain as before", () => {
    expect(walletRegisteredInTime([{ chain: "base", authorized: true, firstAuthorizedAtMs: 100 }], "base", 200)).toBe(true);
    expect(walletRegisteredInTime([{ chain: "base", authorized: true, firstAuthorizedAtMs: 300 }], "base", 200)).toBe(false);
    expect(walletRegisteredInTime([{ chain: "solana", authorized: true, firstAuthorizedAtMs: 100 }], "base", 200)).toBe(false);
  });
});
