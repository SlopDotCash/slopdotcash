// spec/fees/buyback.md, "An EVM order first approves exactly its amount to the pinned bridge"
import { encodeFunctionData, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import { checkedDlnOrder } from "../src/dln/evmCalldata.ts";
import { dlnSourceAbi } from "../src/evm/abi.ts";

describe("checkedDlnOrder allowedTakers comparison", () => {
  const wallet = "0x1111111111111111111111111111111111111111" as const;
  const giveToken = "0x2222222222222222222222222222222222222222" as const;
  const takeToken = "0x3333333333333333333333333333333333333333" as const;
  const receiver = "0x4444444444444444444444444444444444444444" as const;
  const checksummedTaker = "0xAbCdEf0123456789aBcDeF0123456789AbCdEf01" as const;

  const calldata: Hex = encodeFunctionData({
    abi: dlnSourceAbi,
    functionName: "createSaltedOrder",
    args: [
      {
        giveTokenAddress: giveToken,
        giveAmount: 1_000_000n,
        takeTokenAddress: takeToken,
        takeAmount: 990_000n,
        takeChainId: 7565164n,
        receiverDst: receiver,
        givePatchAuthoritySrc: wallet,
        orderAuthorityAddressDst: receiver,
        allowedTakerDst: checksummedTaker.toLowerCase() as Hex,
        externalCall: "0x",
        allowedCancelBeneficiarySrc: wallet,
      },
      42n,
      "0x",
      0,
      "0x",
      "0x",
    ],
  });

  it("matches checksummed allowedTakers entries case-insensitively", () => {
    const result = checkedDlnOrder(calldata, {
      wallet,
      giveToken,
      giveAmount: 1_000_000n,
      takeToken,
      takeChainId: 7565164n,
      receiver,
      allowedTakers: [checksummedTaker],
    });
    expect(result.kind).toBe("Checked");
    if (result.kind === "Checked") {
      expect(result.order.allowedTaker).toBe(checksummedTaker.toLowerCase());
    }
  });

  it("still refuses orders reserving fill for an unlisted taker", () => {
    const result = checkedDlnOrder(calldata, {
      wallet,
      giveToken,
      giveAmount: 1_000_000n,
      takeToken,
      takeChainId: 7565164n,
      receiver,
      allowedTakers: ["0x9999999999999999999999999999999999999999"],
    });
    expect(result.kind).toBe("Refused");
  });
});
