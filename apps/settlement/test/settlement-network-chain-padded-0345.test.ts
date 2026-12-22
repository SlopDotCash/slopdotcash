// spec/settlement/signer.md, "A signer stack signs only for its own networks, and production signs only enabled mainnets as the attester"
import { describe, expect, it } from "vitest";
import { chainFamily, EVM_NATIVE_ASSET, isNativeAssetAddress, networkKeyOf, SOLANA_NATIVE_ASSET } from "../src/kernels/networks.ts";

describe("network chain recording spelling", () => {
  it("names a padded network chain the same as an ordinary one", () => {
    expect(networkKeyOf(" BaseMainnet " as never)).toBe("base-mainnet");
    expect(chainFamily(" Solana " as never)).toBe("solana");
    expect(isNativeAssetAddress(" Solana " as never, ` ${SOLANA_NATIVE_ASSET} `)).toBe(true);
    expect(isNativeAssetAddress(" Base " as never, ` ${EVM_NATIVE_ASSET.toUpperCase()} `)).toBe(true);
  });

  it("still names an ordinary network chain as before", () => {
    expect(networkKeyOf("BaseMainnet")).toBe("base-mainnet");
    expect(chainFamily("solana")).toBe("solana");
    expect(chainFamily("base")).toBe("evm");
    expect(isNativeAssetAddress("base", EVM_NATIVE_ASSET)).toBe(true);
    expect(isNativeAssetAddress("solana", EVM_NATIVE_ASSET)).toBe(false);
  });
});
