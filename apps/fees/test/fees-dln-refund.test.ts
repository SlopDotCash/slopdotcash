// spec/fees/buyback.md, "An unfilled order stays in transit until fulfillment or refund is proven"
import { encodeFunctionResult, parseAbi, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import { giveOrderOf, giveStatus } from "../src/dln/evmCalldata.ts";

const dlnSourceReads = parseAbi([
  "function giveOrders(bytes32) view returns (uint8 status, uint160 giveTokenAddress, uint88 nativeFixFee, uint48 takeChainId, uint208 percentFee, uint256 giveAmount, address affiliateBeneficiary, uint256 affiliateAmount)",
]);

const giveToken = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" as const;
const affiliate = "0x5555555555555555555555555555555555555555" as const;

function giveOrdersData(percentFee: bigint, giveAmount: bigint, affiliateAmount: bigint): Hex {
  return encodeFunctionResult({
    abi: dlnSourceReads,
    functionName: "giveOrders",
    result: [giveStatus.claimedCancel, giveToken, 1000000000000000n, 4663n, percentFee, giveAmount, affiliate, affiliateAmount],
  });
}

describe("giveOrderOf refundable amount", () => {
  it("refunds exactly the locked give amount when the bridge kept a protocol fee", () => {
    const order = giveOrderOf(giveOrdersData(340076n, 849852106n, 0n));
    expect(order).toEqual({ status: giveStatus.claimedCancel, refundable: 849852106n });
  });

  it("refunds exactly the locked give amount when an affiliate fee was recorded", () => {
    const order = giveOrderOf(giveOrdersData(340076n, 849852106n, 50000n));
    expect(order).toEqual({ status: giveStatus.claimedCancel, refundable: 849852106n });
  });

  it("refuses malformed giveOrders data", () => {
    expect(giveOrderOf("0x1234")).toBeUndefined();
  });
});
