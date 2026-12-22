// spec/settlement/signer.md, "A signer stack signs only for its own networks, and production signs only enabled mainnets as the attester"
import { describe, expect, it } from "vitest";
import { chainFamily, EVM_NATIVE_ASSET, isNativeAssetAddress, maxBaseUnitsForChain, networkKeyOf, SOLANA_NATIVE_ASSET } from "../src/kernels/networks.ts";

describe("network recording spelling", () => {
  it("names a padded network the same as an ordinary one", () => {
    expect(networkKeyOf(" BaseMainnet " as never)).toBe("base-mainnet");
    expect(networkKeyOf(" base-mainnet " as never)).toBe("base-mainnet");
    expect(chainFamily(" Solana " as never)).toBe("solana");
    expect(maxBaseUnitsForChain(" Solana " as never)).toBe(maxBaseUnitsForChain("solana"));
    expect(isNativeAssetAddress(" Solana " as never, ` ${SOLANA_NATIVE_ASSET} `)).toBe(true);
    expect(isNativeAssetAddress(" Base " as never, ` ${EVM_NATIVE_ASSET.toUpperCase()} `)).toBe(true);
  });

  it("still names an ordinary network as before", () => {
    expect(networkKeyOf("BaseMainnet")).toBe("base-mainnet");
    expect(networkKeyOf("UnknownMainnet" as never)).toBeUndefined();
    expect(chainFamily("base")).toBe("evm");
    expect(isNativeAssetAddress("solana", EVM_NATIVE_ASSET)).toBe(false);
    expect(isNativeAssetAddress("base", SOLANA_NATIVE_ASSET)).toBe(false);
  });
});
