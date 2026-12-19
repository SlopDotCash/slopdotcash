// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { u32le } from "../src/chain/solana/bytes.ts";

describe("solana u32 little-endian encoding", () => {
  it("encodes values inside the u32 range", () => {
    expect([...u32le(0)]).toEqual([0, 0, 0, 0]);
    expect([...u32le(0x01020304)]).toEqual([4, 3, 2, 1]);
    expect([...u32le(0xffffffff)]).toEqual([255, 255, 255, 255]);
  });

  it("refuses values outside the u32 range instead of wrapping them onto another value", () => {
    for (const value of [-1, 0x100000000, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => u32le(value)).toThrow(RangeError);
    }
  });
});
