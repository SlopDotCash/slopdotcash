// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { EVM_NATIVE_ASSET, isNativeAssetAddress, SOLANA_NATIVE_ASSET } from "../src/kernels/networks.ts";

describe("isNativeAssetAddress whitespace", () => {
  it("reads a native address spelled with surrounding whitespace as native", () => {
    expect(isNativeAssetAddress("solana", ` ${SOLANA_NATIVE_ASSET}\n`)).toBe(true);
    expect(isNativeAssetAddress("base", `\t${EVM_NATIVE_ASSET} `)).toBe(true);
    expect(isNativeAssetAddress("solana", SOLANA_NATIVE_ASSET)).toBe(true);
  });
  it("still refuses the other family's native address and blank text", () => {
    expect(isNativeAssetAddress("solana", ` ${EVM_NATIVE_ASSET} `)).toBe(false);
    expect(isNativeAssetAddress("base", "   ")).toBe(false);
  });
});
