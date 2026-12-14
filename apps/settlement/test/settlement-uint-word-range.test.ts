import { describe, expect, it } from "vitest";
import { uintWord } from "../src/chain/evm/abi.ts";

describe("settlement EVM word encoding", () => {
  it("a word outside the uint256 range is refused, not encoded", () => {
    expect(() => uintWord(-1n)).toThrow(RangeError);
    expect(() => uintWord(1n << 256n)).toThrow(RangeError);
    expect(uintWord(1n)).toBe(`0x${"0".repeat(63)}1`);
    expect(uintWord((1n << 256n) - 1n)).toBe(`0x${"f".repeat(64)}`);
  });
});
