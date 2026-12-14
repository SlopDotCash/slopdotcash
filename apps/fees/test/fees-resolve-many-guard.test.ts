// spec/fees/submissionFeeSends.md, "Story: Send only what is due, once, inside the native ceilings"
import { encodeFunctionData } from "viem";
import { describe, expect, it } from "vitest";
import { resolveManyOf } from "../src/signer/resolverKey.ts";
import { submissionDepositsAbi } from "../src/submissionFee/abi.ts";

const data = (ids: ReadonlyArray<bigint>, refunds: ReadonlyArray<boolean>) =>
  encodeFunctionData({ abi: submissionDepositsAbi, functionName: "resolveMany", args: [ids, refunds] });
const transaction = (calldata: ReturnType<typeof data>) => ({
  chainId: 1,
  to: "0x0000000000000000000000000000000000000001" as const,
  data: calldata,
  nonce: 0,
  gas: 100_000n,
  maxFeePerGas: 2n,
  maxPriorityFeePerGas: 1n,
});

describe("resolveManyOf", () => {
  it("refuses mismatched refund flags and out-of-range transaction fields", () => {
    expect(resolveManyOf("base", transaction(data([1n, 2n], [true, false])))?.ids).toEqual([1, 2]);
    expect(resolveManyOf("base", transaction(data([1n, 2n], [true])))).toBeUndefined();
    expect(resolveManyOf("base", transaction(data([], [])))).toBeUndefined();
    expect(resolveManyOf("base", { ...transaction(data([1n], [true])), nonce: -1 })).toBeUndefined();
    expect(resolveManyOf("base", { ...transaction(data([1n], [true])), chainId: Number.NaN })).toBeUndefined();
    expect(resolveManyOf("base", { ...transaction(data([1n], [true])), gas: -5n })).toBeUndefined();
    expect(resolveManyOf("base", { ...transaction(data([1n], [true])), maxPriorityFeePerGas: 3n })).toBeUndefined();
  });
});
