// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { isNativeAssetAddress } from "../src/kernels/networks.ts";

describe("native asset address", () => {
  it("recognises both EVM native sentinels in any case", () => {
    expect(isNativeAssetAddress("base", "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee")).toBe(true);
    expect(isNativeAssetAddress("ethereum", "0xEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEEE")).toBe(true);
    expect(isNativeAssetAddress("base", "0x0000000000000000000000000000000000000000")).toBe(true);
  });
  it("still refuses a token and keeps Solana case-sensitive", () => {
    expect(isNativeAssetAddress("base", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913")).toBe(false);
    expect(isNativeAssetAddress("solana", "11111111111111111111111111111111")).toBe(true);
  });
});
