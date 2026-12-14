// spec/fees/submissionFeeSends.md, "The resolver signs only resolveMany for due deposits on the published contract, inside its native ceilings"
import { describe, expect, it } from "vitest";
import { resolveManyOf } from "../src/signer/resolverKey.ts";
import { resolveCalldata } from "../src/submissionFee/abi.ts";

const transaction = (entries: ReadonlyArray<{ readonly id: number; readonly refund: boolean }>) => ({
  data: resolveCalldata(entries),
  chainId: 8453,
  to: "0x0000000000000000000000000000000000000001" as const,
  nonce: 0,
  gas: 100000n,
  maxFeePerGas: 1n,
  maxPriorityFeePerGas: 1n,
});

describe("resolveManyOf", () => {
  it("refuses a resolveMany naming one deposit twice", () => {
    expect(resolveManyOf("base", transaction([{ id: 1, refund: true }, { id: 2, refund: false }]))?.ids).toEqual([1, 2]);
    expect(resolveManyOf("base", transaction([{ id: 1, refund: true }, { id: 1, refund: true }]))).toBeUndefined();
    expect(resolveManyOf("base", transaction([{ id: 1, refund: true }, { id: 1, refund: false }]))).toBeUndefined();
  });
});
