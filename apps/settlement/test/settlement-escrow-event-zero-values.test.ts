import { assert, describe, it } from "@effect/vitest";
import type { EvmAddress, Hex } from "../src/chain/evm/abi.ts";
import { EVENT_TOPICS, type EscrowLog, decodeEscrowLogs } from "../src/chain/evm/events.ts";

const source = "0x1111111111111111111111111111111111111111" as EvmAddress;
const word = (value: bigint): Hex => `0x${value.toString(16).padStart(64, "0")}` as Hex;
const log = (topics: ReadonlyArray<Hex>, data: Hex): EscrowLog => ({
  address: source,
  topics,
  data,
  blockNumber: 1n,
  blockHash: word(0xaan),
  transactionHash: word(0xbbn),
  logIndex: 0,
  removed: false,
});
const verdict = (entry: EscrowLog) => {
  const [decoded] = decodeEscrowLogs(source, [entry]);
  return decoded?.kind === "malformed" ? `${decoded.kind}:${decoded.reason}` : decoded?.kind;
};

describe("escrow event zero values the contract never emits", () => {
  it("refuses a PledgeClosed log with amount 0 and a rotation cancellation for the zero address, while accepting the values the contract does emit", () => {
    const pledgeClosed = (amount: bigint) =>
      log([EVENT_TOPICS.PledgeClosed, word(202612n)], `0x${word(amount).slice(2)}${word(1n).slice(2)}` as Hex);
    const rotationCancelled = (proposed: bigint) =>
      log([EVENT_TOPICS.IdentityAuthorityRotationCancelled, word(proposed)], "0x");
    assert.deepStrictEqual(
      {
        pledgeClosedZero: verdict(pledgeClosed(0n)),
        pledgeClosedPositive: verdict(pledgeClosed(5n)),
        rotationCancelledZero: verdict(rotationCancelled(0n)),
        rotationCancelledProposed: verdict(rotationCancelled(0x2222222222222222222222222222222222222222n)),
      },
      {
        pledgeClosedZero: "malformed:InvalidValues",
        pledgeClosedPositive: "event",
        rotationCancelledZero: "malformed:InvalidValues",
        rotationCancelledProposed: "event",
      },
    );
  });
});
