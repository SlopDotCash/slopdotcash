import { describe, expect, it } from "vitest";
import { EVENT_TOPICS } from "@repo/settlement/chain/evm/events";
import { awardReservationsInReceipt } from "../src/wallets/owner/awardReservationEvidence.ts";
const word = (value: bigint) => `0x${value.toString(16).padStart(64, "0")}` as const;
const hash = `0x${"ab".repeat(32)}` as const;
describe("award block hash case", () => {
  it("a block hash spelled in another case is still the receipt block", () => {
    const vault = "0x1111111111111111111111111111111111111111";
    const log = {
      address: vault,
      topics: [EVENT_TOPICS.AwardCommitted, word(7n), word(3n)],
      data: `0x${word(100n).slice(2)}${word(2n).slice(2)}${word(9n).slice(2)}` as const,
      blockNumber: 5n,
      blockHash: `0x${"AB".repeat(32)}` as const,
      transactionHash: hash,
      logIndex: 0,
      removed: false,
    };
    const receipt = { status: "success", transactionHash: hash, blockNumber: 5n, blockHash: hash, transactionIndex: 0n, logs: [log] };
    expect(awardReservationsInReceipt(vault, receipt)).toEqual([{ id: word(7n), actor: "3", source: word(9n), gross: "100", fee: "2" }]);
    expect(awardReservationsInReceipt(vault, { ...receipt, blockHash: word(1n) })).toBeUndefined();
  });
});
