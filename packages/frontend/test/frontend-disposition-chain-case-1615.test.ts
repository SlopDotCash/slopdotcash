import { describe, expect, it } from "vitest";
import { walletRegisteredInTime } from "../src/kernels/disposition.ts";

const wallet = (chain: string, authorized: boolean, firstAuthorizedAtMs: number) => ({ chain, authorized, firstAuthorizedAtMs });

describe("a wallet registered under another chain spelling", () => {
  it("still counts as registered in time", () => {
    expect(walletRegisteredInTime([wallet("EVM", true, 100)], "evm", 200)).toBe(true);
    expect(walletRegisteredInTime([wallet("solana", true, 100)], " Solana ", 200)).toBe(true);
    expect(walletRegisteredInTime([wallet("evm", true, 100)], "evm", 200)).toBe(true);
  });
  it("still does not count an unauthorized, late or other-chain wallet", () => {
    expect(walletRegisteredInTime([wallet("EVM", false, 100)], "evm", 200)).toBe(false);
    expect(walletRegisteredInTime([wallet("EVM", true, 300)], "evm", 200)).toBe(false);
    expect(walletRegisteredInTime([wallet("solana", true, 100)], "evm", 200)).toBe(false);
  });
});
