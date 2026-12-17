import { describe, expect, it } from "vitest";
import { resolveCalldata } from "../src/submissionFee/abi.ts";
import { resolveManyOf } from "../src/signer/resolverKey.ts";
describe("empty resolveMany", () => {
  it("an empty resolveMany names no resolver intent", () => {
    const transaction = { chainId: 8453, to: "0x0000000000000000000000000000000000000001", nonce: 0, gas: 21000n, maxFeePerGas: 1n, maxPriorityFeePerGas: 1n, data: resolveCalldata([]) } as never;
    expect(resolveManyOf("base", transaction)).toBeUndefined();
    const one = { ...(transaction as object), data: resolveCalldata([{ id: 1, refund: true }]) } as never;
    expect(resolveManyOf("base", one)?.ids).toEqual([1]);
  });
});
