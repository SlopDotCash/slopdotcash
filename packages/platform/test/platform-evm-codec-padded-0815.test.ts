// spec/settlement/signer.md, "A bind transaction retires only after its revert is finalized at the canonical block"
import { describe, expect, it } from "vitest";
import { checksum, hash32, hexData, quantity } from "../src/chain/evmCodec.ts";

describe("EVM codec values", () => {
  it("reads padded codec values as their values", () => {
    expect(quantity(" 0x10 ")).toBe(16n);
    expect(quantity(" 0x01 ")).toBeUndefined();
    expect(hash32(` 0x${"AB".repeat(32)} `)).toBe(`0x${"ab".repeat(32)}`);
    expect(hexData(" 0xABCD ")).toBe("0xabcd");
    expect(hexData(" 0xabc ")).toBeUndefined();
    expect(checksum(" 0xde0b295669a9fd93d5f28d9ec85e40f4cb697bae ")).toBe("0xde0B295669a9FD93d5F28D9Ec85E40f4cb697BAe");
    expect(checksum("  ")).toBeUndefined();
  });
});
