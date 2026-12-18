import { describe, expect, it } from "vitest";
import { encodeFunctionData } from "viem";
import { kyberRouterAbi } from "@repo/platform/chain/kyberswap";
import { decodedSwap } from "../src/kyber/swap.ts";
const addr = "0x0000000000000000000000000000000000000001" as const;
const desc = (over: object) => ({
  srcToken: addr, dstToken: addr, srcReceivers: [addr], srcAmounts: [1n],
  feeReceivers: [addr], feeAmounts: [1n], dstReceiver: addr, amount: 2n,
  minReturnAmount: 1n, flags: 0n, permit: "0x" as const, ...over,
});
const data = (over: object) => encodeFunctionData({ abi: kyberRouterAbi, functionName: "swapSimpleMode", args: [addr, desc(over), "0x", "0x"] });
describe("swap receiver amounts", () => {
  it("receivers and amounts differing in count do not decode", () => {
    expect(decodedSwap(data({ feeAmounts: [] }))).toBeUndefined();
    expect(decodedSwap(data({ srcAmounts: [] }))).toBeUndefined();
    expect(decodedSwap(data({}))?.feeReceivers).toBe(1);
  });
});
