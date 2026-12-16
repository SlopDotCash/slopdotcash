import { describe, expect, it } from "vitest";
import { encodeFunctionData } from "viem";
import { orderParties } from "../src/buyback/parties.ts";
import { dlnSourceAbi } from "../src/evm/abi.ts";

const wallets = { source: "0x1111111111111111111111111111111111111111", receiver: "0x2222222222222222222222222222222222222222" } as const;

function orderWithTaker(allowedTakerDst: `0x${string}`) {
  return encodeFunctionData({
    abi: dlnSourceAbi,
    functionName: "createSaltedOrder",
    args: [{
      giveTokenAddress: wallets.source, giveAmount: 1n, takeTokenAddress: "0x", takeAmount: 1n, takeChainId: 1n,
      receiverDst: wallets.receiver, givePatchAuthoritySrc: wallets.source, orderAuthorityAddressDst: wallets.receiver,
      allowedTakerDst, externalCall: "0x", allowedCancelBeneficiarySrc: wallets.source,
    }, 0n, "0x", 0, "0x", "0x"],
  });
}

describe("reserved taker zero address", () => {
  it("reads a zero-address allowed taker as no reservation", () => {
    expect(orderParties(orderWithTaker("0x0000000000000000000000000000000000000000"), wallets)?.reservedTaker).toBe("");
    expect(orderParties(orderWithTaker("0x"), wallets)?.reservedTaker).toBe("");
    expect(orderParties(orderWithTaker("0x3333333333333333333333333333333333333333"), wallets)?.reservedTaker)
      .toBe("0x3333333333333333333333333333333333333333");
  });
});
