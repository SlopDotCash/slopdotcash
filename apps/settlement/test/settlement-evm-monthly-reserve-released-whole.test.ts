// spec/settlement/reserveRelease.md, "Finalized release returns the whole untouched reserve"
import { assert, describe, it } from "@effect/vitest";
import { EVENT_TOPICS, decodeEscrowLogs } from "../src/chain/evm/events.ts";
import type { EvmAddress, Hex } from "../src/chain/evm/abi.ts";

const vault = "0x1111111111111111111111111111111111111111" as EvmAddress;
const word = (value: bigint) => value.toString(16).padStart(64, "0");
const released = (digest: bigint, remaining: bigint, amount: bigint) =>
  decodeEscrowLogs(vault, [
    {
      address: vault,
      topics: [EVENT_TOPICS.MonthlyReserveReleased, `0x${word(202612n)}` as Hex],
      data: `0x${word(digest)}${word(remaining)}${word(amount)}` as Hex,
      blockNumber: 1n,
      blockHash: `0x${word(2n)}` as Hex,
      transactionHash: `0x${word(3n)}` as Hex,
      logIndex: 0,
      removed: false,
    },
  ])[0];

describe("evm monthly reserve release", () => {
  it('refuses a release naming the zero allocation digest (spec/settlement/reserveRelease.md, "Finalized release returns the whole untouched reserve")', () => {
    assert.strictEqual(released(0n, 100n, 100n)?.kind, "malformed");
  });

  it('refuses a partial release of the remaining reserve (spec/settlement/reserveRelease.md, "Finalized release returns the whole untouched reserve")', () => {
    assert.strictEqual(released(7n, 100n, 90n)?.kind, "malformed");
  });

  it('keeps a whole release of a named reserve readable (spec/settlement/reserveRelease.md, "Finalized release returns the whole untouched reserve")', () => {
    assert.strictEqual(released(7n, 100n, 100n)?.kind, "event");
  });
});
