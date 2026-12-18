// spec/fees/buyback.md, "An EVM order first approves exactly its amount to the pinned bridge"
import { describe, expect, it } from "vitest";
import { chainSeed } from "../src/dln/solanaArgs.ts";

describe("chainSeed", () => {
  it("refuses a chain id outside the uint256 seed instead of wrapping it onto another chain", () => {
    expect(() => chainSeed(-1n)).toThrow(RangeError);
    expect(() => chainSeed(1n << 256n)).toThrow(RangeError);
    expect(chainSeed(0n)).toEqual(new Uint8Array(32));
    expect(chainSeed((1n << 256n) - 1n)).toEqual(new Uint8Array(32).fill(0xff));
  });
});
