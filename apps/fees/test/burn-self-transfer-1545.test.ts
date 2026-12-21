// spec/fees/buybackPool.md, "A quarter of all acquired SLOP is the contributor share, the treasury holds the rest, and no burn is decided or signed after the release that ends burns"
import { describe, expect, it } from "vitest";
import { burnTransfers } from "../src/buybackPool/burnTransfers.ts";
import type { TransferLog } from "../src/evm/abi.ts";

const token = "0x00000000000000000000000000000000000000aa";
const wallet = "0x00000000000000000000000000000000000000bb";
const dead = "0x000000000000000000000000000000000000dead";
const other = "0x00000000000000000000000000000000000000cc";
const transferTopic = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const word = (address: string) => `0x${address.slice(2).padStart(64, "0")}` as const;
const log = (from: string, to: string, value: bigint): TransferLog => ({
  address: token,
  topics: [transferTopic, word(from), word(to)],
  data: `0x${value.toString(16).padStart(64, "0")}`,
});

describe("burnTransfers self-transfer", () => {
  it("does not count a wallet-to-wallet transfer as having left the wallet", () => {
    expect(burnTransfers([log(wallet, wallet, 5n), log(wallet, dead, 7n)], token, wallet, dead))
      .toEqual({ left: 7n, burned: 7n });
  });
  it("still counts transfers to the burn address and to anyone else", () => {
    expect(burnTransfers([log(wallet, dead, 7n), log(wallet, other, 3n)], token, wallet, dead))
      .toEqual({ left: 10n, burned: 7n });
  });
});
