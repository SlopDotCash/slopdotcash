import { describe, expect, it } from "vitest";
import { encodeFunctionData } from "viem";
import { orderParties } from "../src/buyback/parties.ts";
import { dlnSourceAbi } from "../src/evm/abi.ts";

const wallet = "0x1111111111111111111111111111111111111111" as const;
const callWithTaker = (allowedTakerDst: `0x${string}`) =>
  encodeFunctionData({
    abi: dlnSourceAbi,
    functionName: "createSaltedOrder",
    args: [
      {
        giveTokenAddress: wallet,
        giveAmount: 1n,
        takeTokenAddress: wallet,
        takeAmount: 1n,
        takeChainId: 1n,
        receiverDst: wallet,
        givePatchAuthoritySrc: wallet,
        orderAuthorityAddressDst: wallet,
        allowedTakerDst,
        externalCall: "0x",
        allowedCancelBeneficiarySrc: wallet,
      },
      1n,
      "0x",
      0,
      "0x",
      "0x",
    ],
  });

describe("orderParties reserved taker", () => {
  it("reads a zero-address taker as no reserved taker and keeps a named one", () => {
    const wallets = { source: wallet, receiver: wallet };
    expect(orderParties(callWithTaker("0x0000000000000000000000000000000000000000"), wallets)?.reservedTaker).toBe("");
    expect(orderParties(callWithTaker("0x2222222222222222222222222222222222222222"), wallets)?.reservedTaker).toBe(
      "0x2222222222222222222222222222222222222222",
    );
  });
});
