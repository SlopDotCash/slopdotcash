// spec/settlement/signer.md, "A signer stack signs only for its own networks, and production signs only enabled mainnets as the attester"
import { describe, expect, it } from "vitest";
import { chainFamily, isChain, isNativeAssetAddress, isNetworkKey, SOLANA_NATIVE_ASSET } from "../src/kernels/networks.ts";

describe("network and chain spelling reading", () => {
  it("reads a network or chain recorded in capitals, padded, or with underscores", () => {
    expect(isNetworkKey(" Base-Mainnet ")).toBe(true);
    expect(isNetworkKey("solana_mainnet")).toBe(true);
    expect(isChain(" Solana ")).toBe(true);
    expect(chainFamily(" Solana " as never)).toBe("solana");
    expect(isNativeAssetAddress(" SOLANA " as never, SOLANA_NATIVE_ASSET)).toBe(true);
    expect(isNetworkKey("bogus-net")).toBe(false);
    expect(chainFamily("base")).toBe("evm");
  });
});
