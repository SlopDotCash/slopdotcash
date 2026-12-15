// spec/settlement/prizePots.md, "Slop prepares one unsigned step and the page signs it only when its own rebuild is identical"
import { describe, expect, it } from "vitest";
import { prizePicksDigest, prizeSplitDigest } from "../src/chain/evm/prizeTypedData.ts";
const vault = "0x0000000000000000000000000000000000000001" as never;
const root = `0x${"11".repeat(32)}` as never;
const zero = `0x${"00".repeat(32)}` as never;
describe("prize split empty", () => {
  it("a split or picks list naming no entries refuses its digest", () => {
    expect(() => prizeSplitDigest(1n, vault, { root, total: 1n, count: 0, round: 0 })).toThrow(RangeError);
    expect(() => prizeSplitDigest(1n, vault, { root, total: 0n, count: 1, round: 0 })).toThrow(RangeError);
    expect(() => prizePicksDigest(1n, vault, { root: zero, total: 1n, count: 1, batch: 0 })).toThrow(RangeError);
  });
  it("a named list still digests", () => {
    expect(prizeSplitDigest(1n, vault, { root, total: 1n, count: 1, round: 0 })).toMatch(/^0x[0-9a-f]{64}$/u);
  });
});
