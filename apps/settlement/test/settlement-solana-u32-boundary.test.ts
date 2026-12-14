// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { readU32, u32le } from "../src/chain/solana/bytes.ts";

describe("u32le", () => {
  it("encodes the u32 range little-endian", () => {
    expect([...u32le(0)]).toEqual([0, 0, 0, 0]);
    expect([...u32le(0xffffffff)]).toEqual([255, 255, 255, 255]);
    expect(readU32(u32le(202612), 0)).toBe(202612);
  });

  it("refuses a value outside the u32 range instead of wrapping it", () => {
    expect(() => u32le(-1)).toThrow(RangeError);
    expect(() => u32le(0x100000000)).toThrow(RangeError);
    expect(() => u32le(1.5)).toThrow(RangeError);
    expect(() => u32le(Number.NaN)).toThrow(RangeError);
  });
});
