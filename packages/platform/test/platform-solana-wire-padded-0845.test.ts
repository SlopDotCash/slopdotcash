// spec/settlement/solanaScan.md, "A fresh scan invocation verifies the selected endpoint's network"
import { describe, expect, it } from "vitest";
import { address, base58Decode, base64Decode, publicKey } from "../src/chain/solanaWire.ts";

describe("Solana wire values", () => {
  it("reads padded wire values as their values", () => {
    expect(publicKey(` ${"1".repeat(32)} `)).toEqual(new Uint8Array(32));
    expect(address(` ${"1".repeat(32)} `)).toBe("1".repeat(32));
    expect(base58Decode(" 0 ")).toBeUndefined();
    expect(address(" 111 ")).toBeUndefined();
    expect(base64Decode(" aGk= ")).toEqual(new Uint8Array([104, 105]));
    expect(base64Decode(" !!! ")).toBeUndefined();
  });
});
