// spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"
import type { Address, Hex } from "viem";
import { describe, expect, it } from "vitest";
import { checkedDlnOrder } from "../src/dln/evmCalldata.ts";
import { type DlnOrderCall, dlnOrderCalldata } from "../src/evm/abi.ts";

const baseOrder: DlnOrderCall = {
  giveToken: "0x1111111111111111111111111111111111111111",
  giveAmount: 1_000_000n,
  takeToken: "0x2222222222222222222222222222222222222222",
  takeAmount: 990_000n,
  takeChainId: 7565164n,
  receiver: "0x3333333333333333333333333333333333333333",
  sourceWallet: "0x4444444444444444444444444444444444444444",
  allowedTaker: undefined,
  salt: 42n,
  metadata: "0xabcd",
};

describe('dlnOrderCalldata validation (spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row")', () => {
  it("refuses odd-length hex metadata instead of silently padding bytes", () => {
    expect(dlnOrderCalldata({ ...baseOrder, metadata: "0x1" as Hex })).toBeUndefined();
    expect(dlnOrderCalldata({ ...baseOrder, metadata: "0xabc" as Hex })).toBeUndefined();
  });

  it("returns undefined instead of throwing when uint256 bounds or addresses are invalid", () => {
    const overflow = 1n << 256n;
    expect(dlnOrderCalldata({ ...baseOrder, giveAmount: overflow })).toBeUndefined();
    expect(dlnOrderCalldata({ ...baseOrder, takeAmount: overflow })).toBeUndefined();
    expect(dlnOrderCalldata({ ...baseOrder, takeChainId: -1n })).toBeUndefined();
    expect(dlnOrderCalldata({ ...baseOrder, takeChainId: overflow })).toBeUndefined();
    expect(dlnOrderCalldata({ ...baseOrder, giveToken: "0x1234" as Address })).toBeUndefined();
  });

  it("encodes valid even-length metadata that round-trips through checkedDlnOrder", () => {
    const calldata = dlnOrderCalldata(baseOrder);
    expect(calldata).toBeDefined();
    if (calldata === undefined) return;
    const checked = checkedDlnOrder(calldata, {
      wallet: baseOrder.sourceWallet,
      giveToken: baseOrder.giveToken,
      giveAmount: baseOrder.giveAmount,
      takeToken: baseOrder.takeToken,
      takeChainId: baseOrder.takeChainId,
      receiver: baseOrder.receiver,
      allowedTakers: [],
    });
    expect(checked.kind).toBe("Checked");
    if (checked.kind === "Checked") {
      expect(checked.order.metadata).toBe("0xabcd");
    }
  });
});
