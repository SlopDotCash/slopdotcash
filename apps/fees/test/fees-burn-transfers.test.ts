// spec/fees/buybackPool.md, "A quarter of all acquired SLOP is the contributor share, the treasury holds the rest, and no burn is decided or signed after the release that ends burns"
import { type Hex, encodeAbiParameters, encodeEventTopics, erc20Abi } from "viem";
import { describe, expect, it } from "vitest";
import { burnTransfers } from "../src/buybackPool/burnTransfers.ts";
import type { TransferLog } from "../src/evm/abi.ts";

const token = "0x1111111111111111111111111111111111111111";
const wallet = "0xAbCdEf0123456789aBcDeF0123456789AbCdEf01";
const dead = "0x000000000000000000000000000000000000dEaD";
const other = "0x2222222222222222222222222222222222222222";

function transferLog(from: string, to: string, value: bigint): TransferLog {
  return {
    address: token,
    topics: encodeEventTopics({ abi: erc20Abi, eventName: "Transfer", args: { from: from as Hex, to: to as Hex } }),
    data: encodeAbiParameters([{ type: "uint256" }], [value]),
  };
}

describe("burnTransfers", () => {
  it("counts a plain burn", () => {
    expect(burnTransfers([transferLog(wallet, dead, 100n)], token, wallet, dead)).toEqual({ left: 100n, burned: 100n });
  });

  it("nets a refund from the burn address in the same receipt", () => {
    const logs = [transferLog(wallet, dead, 100n), transferLog(dead, wallet, 100n)];
    expect(burnTransfers(logs, token, wallet, dead)).toEqual({ left: 0n, burned: 0n });
  });

  it("ignores a self-transfer alongside the burn", () => {
    const logs = [transferLog(wallet, dead, 100n), transferLog(wallet, wallet, 100n)];
    expect(burnTransfers(logs, token, wallet, dead)).toEqual({ left: 100n, burned: 100n });
  });

  it("nets other inflows to the wallet without counting them as un-burned", () => {
    const logs = [transferLog(wallet, dead, 100n), transferLog(other, wallet, 30n)];
    expect(burnTransfers(logs, token, wallet, dead)).toEqual({ left: 70n, burned: 100n });
  });
});
