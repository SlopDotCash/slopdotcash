// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { EVM_NATIVE_ASSET, EVM_ROUTER_NATIVE_ASSET, SOLANA_NATIVE_ASSET, isNativeAssetAddress } from "../src/kernels/networks.ts";

describe("isNativeAssetAddress", () => {
  it("reads a padded or capital-prefixed native address as native", () => {
    expect(isNativeAssetAddress("base", ` 0X${"0".repeat(40)} `)).toBe(true);
    expect(isNativeAssetAddress("ethereum", EVM_NATIVE_ASSET)).toBe(true);
    expect(isNativeAssetAddress("solana", ` ${SOLANA_NATIVE_ASSET} `)).toBe(true);
  });

  it("still refuses an address that is not the native asset", () => {
    expect(isNativeAssetAddress("base", EVM_ROUTER_NATIVE_ASSET)).toBe(false);
    expect(isNativeAssetAddress("base", `0x${"1".repeat(40)}`)).toBe(false);
    expect(isNativeAssetAddress("solana", "")).toBe(false);
  });
});
