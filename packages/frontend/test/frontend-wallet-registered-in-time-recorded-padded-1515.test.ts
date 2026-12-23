// spec/settlement/contributorAllocation.md, "A timely first wallet confirmation survives replacement"
import { describe, expect, it } from "vitest";
import { walletRegisteredInTime } from "../src/kernels/disposition.ts";
const wallet = (chain: string, firstAuthorizedAtMs: number, authorized = true) => ({ chain, authorized, firstAuthorizedAtMs });
describe("wallet registered in time recording spelling", () => {
  it("counts a padded chain the same as an ordinary one", () => {
    expect(walletRegisteredInTime([wallet("base_mainnet", 100)], " Base-Mainnet ", 200)).toBe(true);
    expect(walletRegisteredInTime([wallet(" SOLANA MAINNET ", 100)], "solana-mainnet", 200)).toBe(true);
    expect(walletRegisteredInTime([wallet("", 100)], "   ", 200)).toBe(false);
  });
  it("still counts an ordinary chain as before", () => {
    expect(walletRegisteredInTime([wallet("base-mainnet", 100)], "base-mainnet", 200)).toBe(true);
    expect(walletRegisteredInTime([wallet("base-mainnet", 200)], "base-mainnet", 200)).toBe(false);
    expect(walletRegisteredInTime([wallet("base-mainnet", 100, false)], "base-mainnet", 200)).toBe(false);
    expect(walletRegisteredInTime([wallet("ethereum", 100)], "base-mainnet", 200)).toBe(false);
  });
});
