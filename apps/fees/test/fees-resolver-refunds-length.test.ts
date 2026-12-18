// spec/fees/submissionFeeSends.md, "The resolver signs only resolveMany for due deposits on the published contract, inside its native ceilings"
import { encodeFunctionData, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import { resolveManyOf } from "../src/signer/resolverKey.ts";
import { submissionDepositsAbi, type ResolveTransaction } from "../src/submissionFee/abi.ts";

const transaction = (ids: bigint[], refunds: boolean[]): ResolveTransaction => ({
  chainId: 8453,
  to: "0x1111111111111111111111111111111111111111",
  data: encodeFunctionData({ abi: submissionDepositsAbi, functionName: "resolveMany", args: [ids, refunds] }) as Hex,
  nonce: 0,
  gas: 100000n,
  maxFeePerGas: 1n,
  maxPriorityFeePerGas: 1n,
});

describe("resolveManyOf ids and refunds", () => {
  it("refuses a call whose refunds do not pair with its ids", () => {
    expect(resolveManyOf("base", transaction([1n, 2n], [true]))).toBeUndefined();
    expect(resolveManyOf("base", transaction([1n], [true, false]))).toBeUndefined();
  });

  it("keeps a call whose refunds pair with its ids", () => {
    const intent = resolveManyOf("base", transaction([1n, 2n], [true, false]));
    expect(intent?.ids).toEqual([1, 2]);
    expect(intent?.refunds).toEqual([true, false]);
  });
});
