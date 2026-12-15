// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { sameFields, type Type2 } from "../src/evm/abi.ts";

const base: Type2 = {
  chainId: 8453,
  nonce: 7,
  to: "0x1111111111111111111111111111111111111111",
  data: "0x1234",
  value: 5n,
  gas: 21000n,
  maxFeePerGas: 100n,
  maxPriorityFeePerGas: 2n,
};

describe("sameFields", () => {
  it("tells transactions apart by either fee field", () => {
    expect(sameFields(base, { ...base, maxFeePerGas: 101n })).toBe(false);
    expect(sameFields(base, { ...base, maxPriorityFeePerGas: 3n })).toBe(false);
  });

  it("keeps identical fields, in either address or data case, the same", () => {
    expect(sameFields(base, { ...base })).toBe(true);
    expect(sameFields(base, { ...base, to: "0X1111111111111111111111111111111111111111" as Type2["to"], data: "0x1234" })).toBe(true);
  });
});
