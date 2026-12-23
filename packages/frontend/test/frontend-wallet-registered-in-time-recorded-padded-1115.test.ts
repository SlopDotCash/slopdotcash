// spec/settlement/contributorAllocation.md, "A timely first wallet confirmation survives replacement"
import { describe, expect, it } from "vitest";
import { walletRegisteredInTime, type AllocationWallet } from "../src/kernels/disposition.ts";
const walletOf = (chain: string, patch: Partial<AllocationWallet> = {}): AllocationWallet => ({
  chain,
  authorized: true,
  firstAuthorizedAtMs: 100,
  ...patch,
});
describe("wallet chain recording spelling", () => {
  it("counts a padded chain the same as an ordinary one", () => {
    expect(walletRegisteredInTime([walletOf(" Base ")], "BASE", 200)).toBe(true);
    expect(walletRegisteredInTime([walletOf("solana")], " Solana ", 200)).toBe(true);
    expect(walletRegisteredInTime([walletOf(" Base ")], "base", 200)).toBe(
      walletRegisteredInTime([walletOf("base")], "base", 200),
    );
  });
  it("still reads an ordinary wallet as before", () => {
    expect(walletRegisteredInTime([walletOf("base")], "base", 200)).toBe(true);
    expect(walletRegisteredInTime([walletOf("base")], "solana", 200)).toBe(false);
    expect(walletRegisteredInTime([walletOf(" Base ", { authorized: false })], "base", 200)).toBe(false);
    expect(walletRegisteredInTime([walletOf(" Base ", { firstAuthorizedAtMs: 200 })], "base", 200)).toBe(false);
    expect(walletRegisteredInTime([], "base", 200)).toBe(false);
  });
});
