import { EVENT_TOPICS } from "@repo/settlement/chain/evm/events";
import { describe, expect, it } from "vitest";
import { awardReservationsInReceipt } from "../src/wallets/owner/awardReservationEvidence.ts";

const word = (value: number) => `0x${value.toString(16).padStart(64, "0")}`;
const vault = `0x${"11".repeat(20)}`;
const blockHash = `0x${"ab".repeat(32)}`;
const log = {
  address: vault,
  topics: [EVENT_TOPICS.AwardCommitted, word(1), word(42)],
  data: `0x${word(1000).slice(2)}${word(20).slice(2)}${word(7).slice(2)}`,
  blockNumber: 10n,
  blockHash,
  transactionHash: `0x${"cd".repeat(32)}`,
  logIndex: 0,
  removed: false,
};
const receipt = (hash: string) => ({ status: "0x1", transactionHash: log.transactionHash, blockNumber: 10n, blockHash: hash, transactionIndex: 0n, logs: [log] }) as never;

describe("awardReservationsInReceipt", () => {
  it("accepts a receipt whose block hash is upper-case", () => {
    expect(awardReservationsInReceipt(vault, receipt(blockHash.toUpperCase().replace("0X", "0x")))).toEqual([
      { id: word(1), actor: "42", source: word(7), gross: "1000", fee: "20" },
    ]);
  });
  it("still accepts the same case and refuses a different block", () => {
    expect(awardReservationsInReceipt(vault, receipt(blockHash))).toHaveLength(1);
    expect(awardReservationsInReceipt(vault, receipt(`0x${"ef".repeat(32)}`))).toBeUndefined();
  });
});
