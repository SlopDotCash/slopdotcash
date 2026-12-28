// spec/settlement/escrow.md, "Events apply once, in canonical block and event order"
import { assert, describe, it } from "@effect/vitest";
import { EVENT_TOPICS, decodeEscrowLogs } from "../src/chain/evm/events.ts";
import type { EvmAddress, Hex } from "../src/chain/evm/abi.ts";

const vault = "0x1111111111111111111111111111111111111111" as EvmAddress;
const word = (value: bigint) => value.toString(16).padStart(64, "0");
const proposed = (current: bigint, next: bigint) =>
  decodeEscrowLogs(vault, [
    {
      address: vault,
      topics: [
        EVENT_TOPICS.IdentityAuthorityRotationProposed,
        `0x${word(current)}` as Hex,
        `0x${word(next)}` as Hex,
      ],
      data: `0x${word(1_800_000_000n)}` as Hex,
      blockNumber: 1n,
      blockHash: `0x${word(2n)}` as Hex,
      transactionHash: `0x${word(3n)}` as Hex,
      logIndex: 0,
      removed: false,
    },
  ])[0];

const authority = 0x2222222222222222222222222222222222222222n;
const replacement = 0x3333333333333333333333333333333333333333n;

describe("evm identity authority rotation proposed", () => {
  it('refuses a proposal naming the current authority as its own replacement (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    assert.strictEqual(proposed(authority, authority)?.kind, "malformed");
  });

  it('keeps a proposal naming a different authority readable (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    assert.strictEqual(proposed(authority, replacement)?.kind, "event");
  });

  it('keeps a zero proposed authority refused (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    assert.strictEqual(proposed(authority, 0n)?.kind, "malformed");
  });
});
