// spec/settlement/bindingAuthority.md, "Only the current authority binds, for the current version and before expiry, with the wallet's own signature"
import { describe, expect, it } from "vitest";
import { contractSignature } from "../src/chain/evm/transactions.ts";

const word = (value: bigint) => value.toString(16).padStart(64, "0");
const signature = (r: bigint, s: bigint) => `0x${word(r)}${word(s)}1b`;

describe("contract signature", () => {
  it("refuses an r outside the curve range", () => {
    expect(contractSignature(signature(0n, 1n))).toBeUndefined();
    expect(contractSignature(signature(0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n, 1n))).toBeUndefined();
    expect(contractSignature(signature(1n, 1n))).toBe(signature(1n, 1n));
  });
});
