import { describe, expect, it } from "vitest";
import { burnTransfers } from "../src/buybackPool/burnTransfers.ts";
import type { Hex } from "viem";
import type { TransferLog } from "../src/evm/abi.ts";

const token = "0x1111111111111111111111111111111111111111";
const wallet = "0x2222222222222222222222222222222222222222";
const dead = "0x000000000000000000000000000000000000dead";
const other = "0x3333333333333333333333333333333333333333";
const topic = (address: string): Hex => `0x${address.slice(2).padStart(64, "0")}` as Hex;
const log = (from: string, to: string, value: bigint): TransferLog => ({
  address: token,
  topics: ["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef", topic(from), topic(to)],
  data: `0x${value.toString(16).padStart(64, "0")}` as Hex,
});

describe("burn transfers", () => {
  it("a transfer back to the wallet itself never left it", () => {
    const moved = burnTransfers([log(wallet, wallet, 7n), log(wallet, dead, 3n), log(wallet, other, 2n)], token, wallet, dead);
    expect(moved).toEqual({ left: 5n, burned: 3n });
  });
});
