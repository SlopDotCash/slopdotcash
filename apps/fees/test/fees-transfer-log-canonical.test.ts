// spec/fees/buybackPool.md, "Half of all acquired SLOP is burned, the fee wallet holds the rest, and a failed burn retries the same share"
import type { Hex } from "viem";
import { describe, expect, it } from "vitest";
import { burnTransfers } from "../src/buybackPool/burnTransfers.ts";
import { creditedTo, tokenTransfers, type TransferLog } from "../src/evm/abi.ts";

const token = "0x2222222222222222222222222222222222222222";
const wallet = "0x1111111111111111111111111111111111111111";
const dead = "0x000000000000000000000000000000000000dead";
const signature = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef" as Hex;
const topic = (address: string): Hex => `0x${"0".repeat(24)}${address.slice(2)}` as Hex;
const data = `0x${(100n).toString(16).padStart(64, "0")}` as Hex;
const canonical: TransferLog = { address: token, topics: [signature, topic(wallet), topic(dead)], data };

describe("tokenTransfers canonical Transfer logs", () => {
  it("still reads a canonical Transfer log", () => {
    expect(tokenTransfers([canonical], token)).toEqual([
      { from: wallet, to: "0x000000000000000000000000000000000000dEaD", value: 100n },
    ]);
    expect(burnTransfers([canonical], token, wallet, dead)).toEqual({ left: 100n, burned: 100n });
    expect(creditedTo([canonical], token, dead)).toBe(100n);
  });

  it("does not count a log carrying a fourth topic as a Transfer", () => {
    const log: TransferLog = { ...canonical, topics: [...canonical.topics, topic(wallet)] };
    expect(tokenTransfers([log], token)).toEqual([]);
    expect(burnTransfers([log], token, wallet, dead)).toEqual({ left: 0n, burned: 0n });
  });

  it("does not count a log with trailing data words as a Transfer", () => {
    const log: TransferLog = { ...canonical, data: `${data}${"ff".repeat(32)}` as Hex };
    expect(tokenTransfers([log], token)).toEqual([]);
    expect(creditedTo([log], token, dead)).toBe(0n);
  });

  it("does not count a log with dirty address-topic padding as a Transfer", () => {
    const dirty = `0x${"ff".repeat(12)}${wallet.slice(2)}` as Hex;
    const log: TransferLog = { ...canonical, topics: [signature, dirty, topic(dead)] };
    expect(tokenTransfers([log], token)).toEqual([]);
    expect(burnTransfers([log], token, wallet, dead)).toEqual({ left: 0n, burned: 0n });
  });
});
