// spec/fees/buyback.md, "An EVM order first approves exactly its amount to the pinned bridge"
import type { Address, Hex } from "viem";
import { describe, expect, it } from "vitest";
import { type DlnOrderCall, dlnOrderCalldata } from "../src/evm/abi.ts";

const order: DlnOrderCall = {
  giveToken: "0x2222222222222222222222222222222222222222" as Address,
  giveAmount: 1_000_000n,
  takeToken: "0x3333333333333333333333333333333333333333" as Address,
  takeAmount: 990_000n,
  takeChainId: 4663n,
  receiver: "0x4444444444444444444444444444444444444444" as Address,
  sourceWallet: "0x1111111111111111111111111111111111111111" as Address,
  allowedTaker: undefined,
  salt: 42n,
  metadata: "0x" as Hex,
};

describe("dlnOrderCalldata bounds", () => {
  it("refuses amounts and a chain id outside uint256 instead of throwing", () => {
    expect(dlnOrderCalldata({ ...order, giveAmount: 2n ** 256n })).toBeUndefined();
    expect(dlnOrderCalldata({ ...order, takeAmount: 2n ** 256n })).toBeUndefined();
    expect(dlnOrderCalldata({ ...order, takeChainId: -1n })).toBeUndefined();
  });

  it("refuses odd-length metadata and a malformed address instead of throwing", () => {
    expect(dlnOrderCalldata({ ...order, metadata: "0x123" as Hex })).toBeUndefined();
    expect(dlnOrderCalldata({ ...order, receiver: "0x1234" as Address })).toBeUndefined();
  });

  it("still encodes an in-range order", () => {
    expect(dlnOrderCalldata(order)).toMatch(/^0x[0-9a-f]+$/u);
  });
});
