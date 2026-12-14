// spec/settlement/referralWatch.md, "every finalized distributor event is canonical and covered once"
import { assert, describe, it } from "@effect/vitest";
import { type ChainLog, canonicalEvent } from "../src/referrals/watchChecks.ts";

const distributor = `0x${"d".repeat(40)}`;
const other = `0x${"e".repeat(40)}`;
const entry: ChainLog = {
  address: distributor,
  topics: [`0x${"a".repeat(64)}` as const],
  data: "0x01",
  blockNumber: 5n,
  blockHash: `0x${"b".repeat(64)}` as const,
  transactionHash: `0x${"c".repeat(64)}` as const,
  transactionIndex: 0,
  logIndex: 2,
  removed: false,
};
const receipt = {
  transactionHash: entry.transactionHash,
  blockHash: entry.blockHash,
  blockNumber: 5n,
  transactionIndex: 0,
  status: "success" as const,
  to: distributor,
  logs: [entry],
};
const block = { number: 5n, hash: entry.blockHash, transactions: [entry.transactionHash] };

describe("canonicalEvent distributor address", () => {
  it("accepts the distributor's own log, whatever case the distributor is spelled in", () => {
    assert.strictEqual(canonicalEvent({ ...entry }, receipt, block, distributor), true);
    assert.strictEqual(canonicalEvent({ ...entry }, receipt, block, `0x${"dD".repeat(20)}`), true);
  });

  it("refuses a log naming another contract, even with the distributor's entry in the receipt", () => {
    assert.strictEqual(canonicalEvent({ ...entry, address: other }, receipt, block, distributor), false);
  });

  it("still refuses removed logs and logs at another index", () => {
    assert.strictEqual(canonicalEvent({ ...entry, removed: true }, receipt, block, distributor), false);
    assert.strictEqual(canonicalEvent({ ...entry, logIndex: 3 }, receipt, block, distributor), false);
  });
});
