// spec/settlement/prizeSigner.md, "A list is signed only after the window ends, for the next round or batch, while the contract can still take it"
import { assert, describe, it } from "@effect/vitest";
import { decodePrizeSplit } from "../src/chain/evm/prizeState.ts";

const word = (value: bigint) => value.toString(16).padStart(64, "0");
const split = `0x${word(0xaan)}${word(100n)}${word(4n)}${word(1n)}${word(1000n)}${word(0n)}${word(0n)}` as const;
const chunks = (count: bigint, committedChunks: bigint) => `0x${word(count)}${word(committedChunks)}${word(0n)}` as const;

describe("evm prize split chunk counts", () => {
  it('refuses more committed chunks than the split holds (spec/settlement/prizeSigner.md, "A list is signed only after the window ends, for the next round or batch, while the contract can still take it")', () => {
    assert.strictEqual(decodePrizeSplit(split, chunks(2n, 5n)), undefined);
  });

  it('refuses more chunks than a split list can hold (spec/settlement/prizeSigner.md, "A list is signed only after the window ends, for the next round or batch, while the contract can still take it")', () => {
    assert.strictEqual(decodePrizeSplit(split, chunks(11n, 0n)), undefined);
  });

  it('keeps a split whose committed chunks fit its chunk count (spec/settlement/prizeSigner.md, "A list is signed only after the window ends, for the next round or batch, while the contract can still take it")', () => {
    assert.strictEqual(decodePrizeSplit(split, chunks(2n, 2n))?.committedChunks, 2);
  });

  it('keeps a fully committed two-chunk split whose mask is 0b11 (spec/settlement/prizeSigner.md, "A list is signed only after the window ends, for the next round or batch, while the contract can still take it")', () => {
    assert.strictEqual(decodePrizeSplit(split, chunks(2n, 3n))?.committedChunks, 3);
  });

  it('keeps a three-chunk split after only its third chunk commits (spec/settlement/prizeSigner.md, "A list is signed only after the window ends, for the next round or batch, while the contract can still take it")', () => {
    assert.strictEqual(decodePrizeSplit(split, chunks(3n, 4n))?.committedChunks, 4);
  });

  it('refuses a two-chunk split with a bit set for a third chunk (spec/settlement/prizeSigner.md, "A list is signed only after the window ends, for the next round or batch, while the contract can still take it")', () => {
    assert.strictEqual(decodePrizeSplit(split, chunks(2n, 4n)), undefined);
  });

  it('keeps the empty split readable (spec/settlement/prizeSigner.md, "A list is signed only after the window ends, for the next round or batch, while the contract can still take it")', () => {
    assert.strictEqual(decodePrizeSplit(split, chunks(0n, 0n))?.chunks, 0);
  });
});
