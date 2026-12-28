// spec/settlement/referralWatch.md, "every finalized distributor event is canonical and covered once"
import { assert, describe, it } from "@effect/vitest";
import { type ChainLog, canonicalEvent } from "../src/referrals/watchChecks.ts";

const distributor = "0x1111111111111111111111111111111111111111";
const blockHash = `0x${"b".repeat(64)}` as const;
const transactionHash = `0x${"c".repeat(64)}` as const;

const logAt = (logIndex: number): ChainLog => ({
  address: distributor,
  topics: [`0x${"a".repeat(64)}`],
  data: "0x",
  blockNumber: 10n,
  blockHash,
  transactionHash,
  transactionIndex: 0,
  logIndex,
  removed: false,
});

const canonical = (logIndex: number) => {
  const log = logAt(logIndex);
  return canonicalEvent(
    log,
    { transactionHash, blockHash, blockNumber: 10n, transactionIndex: 0, status: "success", to: distributor, logs: [log] },
    { number: 10n, hash: blockHash, transactions: [transactionHash] },
    distributor,
  );
};

describe("canonical referral event log index", () => {
  it('refuses a log index no chain log can carry (spec/settlement/referralWatch.md, "every finalized distributor event is canonical and covered once")', () => {
    for (const logIndex of [-1, 1.5, 2 ** 53]) assert.strictEqual(canonical(logIndex), false, String(logIndex));
  });

  it('keeps real log indexes canonical (spec/settlement/referralWatch.md, "every finalized distributor event is canonical and covered once")', () => {
    for (const logIndex of [0, 1, 255]) assert.strictEqual(canonical(logIndex), true, String(logIndex));
  });
});
