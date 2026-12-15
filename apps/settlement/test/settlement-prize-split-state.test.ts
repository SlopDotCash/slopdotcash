// spec/contracts/evmPrize.md, "Anyone proposes the split signer's attested split once the window has ended, at least 72 hours before the backstop, and only a split that will commit"
import { assert, describe, it } from "@effect/vitest";
import type { Hex } from "../src/chain/evm/abi.ts";
import { decodePrizeSplit } from "../src/chain/evm/prizeState.ts";
const word = (value: bigint | number): string => BigInt(value).toString(16).padStart(64, "0");
const split = (change: { readonly root?: bigint; readonly total?: bigint; readonly count?: number; readonly round?: number; readonly proposedAt?: bigint; readonly objected?: boolean; readonly committed?: boolean; } = {}): Hex => `0x${[word(change.root ?? 0n),word(change.total ?? 0n),word(change.count ?? 0),word(change.round ?? 0),word(change.proposedAt ?? 0n),word(change.objected === true ? 1 : 0),word(change.committed === true ? 1 : 0)].join("")}` as Hex;
const chunks = (change: { readonly count?: number; readonly mask?: number; readonly voided?: boolean } = {}): Hex => `0x${[word(change.count ?? 0), word(change.mask ?? 0), word(change.voided === true ? 1 : 0)].join("")}` as Hex;
const proposed = { root: 7n, total: 100n, count: 2, round: 1, proposedAt: 1_000n } as const;
describe("prize split state decode", () => {
  it("decodes the empty, pending, objected and committed states the vault can hold", () => {
    assert.deepStrictEqual(decodePrizeSplit(split(), chunks()), { round: 0, proposedAt: 0n, chunks: 0, objected: false, committed: false, committedChunks: 0, voided: false });
    assert.strictEqual(decodePrizeSplit(split(proposed), chunks({ count: 1 }))?.round, 1);
    assert.strictEqual(decodePrizeSplit(split({ ...proposed, objected: true }), chunks({ count: 1 }))?.objected, true);
    assert.strictEqual(decodePrizeSplit(split({ ...proposed, committed: true }), chunks({ count: 1, mask: 1 }))?.committed, true);
    assert.strictEqual(decodePrizeSplit(split({ ...proposed, count: 60 }), chunks({ count: 2, mask: 1 }))?.committedChunks, 1);
  });
  it("refuses a split state the vault cannot hold", () => {
    const malformed: ReadonlyArray<readonly [Hex, Hex]> = [
      [split(), chunks({ count: 2 })],
      [split(proposed), chunks()],
      [split({ round: 1 }), chunks({ count: 1 })],
      [split(proposed), chunks({ count: 1, mask: 2 })],
      [split({ ...proposed, count: 60, committed: true }), chunks({ count: 2, mask: 1 })],
      [split(proposed), chunks({ count: 1, mask: 1 })],
      [split({ ...proposed, count: 60, objected: true }), chunks({ count: 2, mask: 1 })],
      [split({ ...proposed, objected: true }), chunks({ count: 1, voided: true })],
      [split(proposed), chunks({ count: 11 })],
      [split({ ...proposed, count: 51 }), chunks({ count: 1 })],
    ];
    for (const [answer, chunkAnswer] of malformed) assert.strictEqual(decodePrizeSplit(answer, chunkAnswer), undefined);
  });
});
