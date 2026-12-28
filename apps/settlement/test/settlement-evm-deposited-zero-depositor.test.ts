// spec/settlement/escrow.md, "Events apply once, in canonical block and event order"
import { assert, describe, it } from "@effect/vitest";
import { EVENT_TOPICS, decodeEscrowLogs } from "../src/chain/evm/events.ts";
import type { EvmAddress, Hex } from "../src/chain/evm/abi.ts";

const vault = "0x1111111111111111111111111111111111111111" as EvmAddress;
const word = (value: bigint) => value.toString(16).padStart(64, "0");
const deposited = (depositor: bigint, amount: bigint) =>
  decodeEscrowLogs(vault, [
    {
      address: vault,
      topics: [EVENT_TOPICS.Deposited, `0x${word(depositor)}` as Hex],
      data: `0x${word(amount)}` as Hex,
      blockNumber: 1n,
      blockHash: `0x${word(2n)}` as Hex,
      transactionHash: `0x${word(3n)}` as Hex,
      logIndex: 0,
      removed: false,
    },
  ])[0];

describe("evm deposited depositor", () => {
  it('refuses a deposit from the zero depositor (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    assert.strictEqual(deposited(0n, 100n)?.kind, "malformed");
  });

  it('keeps a deposit from a real depositor readable (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    assert.strictEqual(deposited(0x2222222222222222222222222222222222222222n, 100n)?.kind, "event");
  });
});
