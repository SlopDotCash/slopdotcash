// spec/settlement/escrow.md, "Events apply once, in canonical block and event order"
import { assert, describe, it } from "@effect/vitest";
import { EVENT_TOPICS, decodeEscrowLogs } from "../src/chain/evm/events.ts";
import type { EvmAddress, Hex } from "../src/chain/evm/abi.ts";

const vault = "0x1111111111111111111111111111111111111111" as EvmAddress;
const word = (value: bigint) => value.toString(16).padStart(64, "0");
const withdrawn = (destination: bigint) =>
  decodeEscrowLogs(vault, [
    {
      address: vault,
      topics: [EVENT_TOPICS.UnusedWithdrawn, `0x${word(destination)}` as Hex],
      data: `0x${word(100n)}${word(90n)}${word(10n)}` as Hex,
      blockNumber: 1n,
      blockHash: `0x${word(2n)}` as Hex,
      transactionHash: `0x${word(3n)}` as Hex,
      logIndex: 0,
      removed: false,
    },
  ])[0];

describe("evm unused withdrawal destination", () => {
  it('refuses a withdrawal to the zero destination (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    assert.strictEqual(withdrawn(0n)?.kind, "malformed");
  });

  it('keeps a withdrawal to a real destination readable (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    assert.strictEqual(withdrawn(0x2222222222222222222222222222222222222222n)?.kind, "event");
  });
});
