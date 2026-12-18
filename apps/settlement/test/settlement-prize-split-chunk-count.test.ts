
import { describe, expect, it } from "vitest";
import { decodePrizeSplit } from "../src/chain/evm/prizeState.ts";
const word = (value: bigint) => value.toString(16).padStart(64, "0");
const split = `0x${word(0n)}${word(0n)}${word(0n)}${word(1n)}${word(2n)}${word(0n)}${word(0n)}` as const;
describe("prize split chunk count", () => {
  it("more committed chunks than chunks does not read", () => {
    expect(decodePrizeSplit(split, `0x${word(2n)}${word(3n)}${word(0n)}` as const)).toBeUndefined();
    expect(decodePrizeSplit(split, `0x${word(2n)}${word(2n)}${word(0n)}` as const)?.committedChunks).toBe(2);
  });
});
