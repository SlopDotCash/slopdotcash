// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { isNativeAssetAddress, type Chain } from "../src/kernels/networks.ts";
const nativeOf = (chain: string, address: string) => isNativeAssetAddress(chain as Chain, address);
const EVM_NATIVE = "0x0000000000000000000000000000000000000000";
const SOLANA_NATIVE = "11111111111111111111111111111111";
describe("native asset recording spelling", () => {
  it("recognises a padded native asset the same as an ordinary one", () => {
    expect(nativeOf(" Base ", ` 0X${EVM_NATIVE.slice(2)} `)).toBe(true);
    expect(nativeOf(" Solana ", ` ${SOLANA_NATIVE} `)).toBe(true);
    expect(nativeOf("SOLANA", SOLANA_NATIVE)).toBe(true);
  });
  it("still reads an ordinary address as before", () => {
    expect(nativeOf("base", EVM_NATIVE)).toBe(true);
    expect(nativeOf("solana", SOLANA_NATIVE)).toBe(true);
    expect(nativeOf("base", "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913")).toBe(false);
    expect(nativeOf("solana", EVM_NATIVE)).toBe(false);
    expect(nativeOf("base", "")).toBe(false);
  });
});
