// spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"
import { describe, expect, it } from "vitest";
import { sameFields, type Type2 } from "../src/evm/abi.ts";

const base: Type2 = { chainId: 8453, nonce: 1, to: "0x0000000000000000000000000000000000000001", data: "0x", value: 0n, gas: 21000n, maxFeePerGas: 100n, maxPriorityFeePerGas: 1n };

describe("same fields fees", () => {
  it("a different fee cap is not the same transaction", () => {
    expect(sameFields(base, { ...base, maxFeePerGas: 200n })).toBe(false);
    expect(sameFields(base, { ...base, maxPriorityFeePerGas: 2n })).toBe(false);
  });
  it("identical fields still match, case aside", () => {
    expect(sameFields(base, { ...base })).toBe(true);
    expect(sameFields(base, { ...base, nonce: 2 })).toBe(false);
  });
});
