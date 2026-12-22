// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { chainFamily, EVM_NATIVE_ASSET, isChain, isNativeAssetAddress, isNetworkKey, networkKeyOf, SOLANA_NATIVE_ASSET } from "../src/kernels/networks.ts";

describe("network recording spelling", () => {
  it("names a padded network the same as an ordinary one", () => {
    expect(isNetworkKey(" Base-Mainnet ")).toBe(true);
    expect(networkKeyOf(" SolanaMainnet " as never)).toBe("solana-mainnet");
    expect(isChain(" Solana ")).toBe(true);
    expect(chainFamily(" Solana " as never)).toBe("solana");
    expect(isNativeAssetAddress(" Solana " as never, ` ${SOLANA_NATIVE_ASSET} `)).toBe(true);
    expect(isNativeAssetAddress("base", ` ${EVM_NATIVE_ASSET.toUpperCase()} `)).toBe(true);
  });

  it("still names an ordinary network as before", () => {
    expect(isNetworkKey("base-mainnet")).toBe(true);
    expect(networkKeyOf("SolanaMainnet")).toBe("solana-mainnet");
    expect(isChain("solana")).toBe(true);
    expect(chainFamily("base")).toBe("evm");
    expect(isNativeAssetAddress("solana", SOLANA_NATIVE_ASSET)).toBe(true);
    expect(isNetworkKey("not-a-network")).toBe(false);
    expect(isChain("not-a-chain")).toBe(false);
  });
});
