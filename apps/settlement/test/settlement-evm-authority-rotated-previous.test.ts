// spec/settlement/escrow.md, "Events apply once, in canonical block and event order"
import { assert, describe, it } from "@effect/vitest";
import { EVENT_TOPICS, decodeEscrowLogs } from "../src/chain/evm/events.ts";
import type { EvmAddress, Hex } from "../src/chain/evm/abi.ts";

const vault = "0x1111111111111111111111111111111111111111" as EvmAddress;
const word = (value: bigint) => value.toString(16).padStart(64, "0");
const rotated = (previous: bigint, current: bigint) =>
  decodeEscrowLogs(vault, [
    {
      address: vault,
      topics: [EVENT_TOPICS.IdentityAuthorityRotated, `0x${word(previous)}` as Hex, `0x${word(current)}` as Hex],
      data: "0x" as Hex,
      blockNumber: 1n,
      blockHash: `0x${word(2n)}` as Hex,
      transactionHash: `0x${word(3n)}` as Hex,
      logIndex: 0,
      removed: false,
    },
  ])[0];

const authority = 0x2222222222222222222222222222222222222222n;
const replacement = 0x3333333333333333333333333333333333333333n;

describe("evm identity authority rotated previous", () => {
  it('refuses a rotation from the zero authority (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    assert.strictEqual(rotated(0n, replacement)?.kind, "malformed");
  });

  it('refuses a rotation to the same authority (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    assert.strictEqual(rotated(authority, authority)?.kind, "malformed");
  });

  it('keeps a rotation between distinct authorities readable (spec/settlement/escrow.md, "Events apply once, in canonical block and event order")', () => {
    assert.strictEqual(rotated(authority, replacement)?.kind, "event");
  });
});
