// spec/settlement/prizePots.md, "A pot pays in the network's stablecoin or a reviewed project token"
import { describe, expect, it } from "vitest";
import { prizeTokenOf } from "../src/kernels/prizeTokens.ts";

describe("prizeTokenOf", () => {
  it("finds a token whose address carries surrounding space", () => {
    expect(prizeTokenOf("base-mainnet", " 0x833589fcd6edb6e08f4c7c32d4f71b54bda02913 ")?.symbol).toBe("USDC");
    expect(prizeTokenOf("solana-mainnet", " EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v\n")?.symbol).toBe("USDC");
    expect(prizeTokenOf("base-mainnet", " 0x0000000000000000000000000000000000000000 ")).toBeUndefined();
  });
});
