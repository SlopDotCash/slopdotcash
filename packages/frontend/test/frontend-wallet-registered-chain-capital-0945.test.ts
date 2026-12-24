import { describe, expect, it } from "vitest";
import { walletRegisteredInTime } from "../src/kernels/disposition.ts";

const wallet = (chain: string, authorized = true, firstAuthorizedAtMs = 100) => ({ chain, authorized, firstAuthorizedAtMs });

describe("a wallet chain written in capitals", () => {
  it("still counts as registered in time", () => {
    expect(walletRegisteredInTime([wallet("Base")], "base", 200)).toBe(true);
    expect(walletRegisteredInTime([wallet("base")], "BASE", 200)).toBe(true);
    expect(walletRegisteredInTime([wallet("base")], "base", 200)).toBe(true);
    expect(walletRegisteredInTime([wallet("Solana")], "base", 200)).toBe(false);
    expect(walletRegisteredInTime([wallet("Base", false)], "base", 200)).toBe(false);
    expect(walletRegisteredInTime([wallet("Base", true, 200)], "base", 200)).toBe(false);
  });
});
