// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { encodeFunctionData, type Address, type Hex } from "viem";
import { kyberRouterAbi } from "@repo/platform/chain/kyberswap";
import { decodedSwap, swapBound } from "../src/kyber/swap.ts";

const wallet = "0x1111111111111111111111111111111111111111" as Address;
const attacker = "0x4444444444444444444444444444444444444444" as Address;

function desc(overrides: {
  srcReceivers?: ReadonlyArray<Address>;
  srcAmounts?: ReadonlyArray<bigint>;
  flags?: bigint;
  permit?: Hex;
} = {}) {
  return {
    srcToken: "0x2222222222222222222222222222222222222222" as Address,
    dstToken: "0x3333333333333333333333333333333333333333" as Address,
    srcReceivers: overrides.srcReceivers ?? [],
    srcAmounts: overrides.srcAmounts ?? [],
    feeReceivers: [] as ReadonlyArray<Address>,
    feeAmounts: [] as ReadonlyArray<bigint>,
    dstReceiver: wallet,
    amount: 1000n,
    minReturnAmount: 900n,
    flags: overrides.flags ?? 0n,
    permit: overrides.permit ?? ("0x" as Hex),
  };
}

function bound(data: Hex): boolean {
  const description = decodedSwap(data);
  return description !== undefined && swapBound(description, wallet);
}

function swap(overrides: Parameters<typeof desc>[0] = {}): Hex {
  return encodeFunctionData({
    abi: kyberRouterAbi,
    functionName: "swap",
    args: [{ callTarget: wallet, approveTarget: wallet, targetData: "0x", desc: desc(overrides), clientData: "0x" }],
  });
}

function simple(caller: Address, overrides: Parameters<typeof desc>[0] = {}): Hex {
  return encodeFunctionData({
    abi: kyberRouterAbi,
    functionName: "swapSimpleMode",
    args: [caller, desc(overrides), "0x", "0x"],
  });
}

describe("Kyber swap description binding", () => {
  it("accepts the genuine build shape, empty source split included", () => {
    expect(bound(swap())).toBe(true);
    expect(bound(swap({ srcReceivers: [wallet, wallet], srcAmounts: [400n, 600n] }))).toBe(true);
    expect(bound(simple(wallet))).toBe(true);
  });

  it("refuses a permit, flags or a source split the build never requested", () => {
    expect(bound(swap({ permit: "0xdeadbeef" }))).toBe(false);
    expect(bound(swap({ flags: 999999n }))).toBe(false);
    expect(bound(swap({ srcReceivers: [attacker], srcAmounts: [1n] }))).toBe(false);
    expect(bound(swap({ srcReceivers: [attacker] }))).toBe(false);
    expect(bound(swap({ srcAmounts: [1000n] }))).toBe(false);
  });

  it("refuses the simple-mode entry naming another caller", () => {
    expect(bound(simple(attacker))).toBe(false);
  });
});
