// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { u32le } from "../src/chain/solana/bytes.ts";

describe("solana u32le (spec/settlement/money.md, \"Contract amounts stay inside the unsigned integer range of their network\")", () => {
  it("encodes the u32 bounds little-endian", () => {
    expect([...u32le(0)]).toEqual([0, 0, 0, 0]);
    expect([...u32le(0x01020304)]).toEqual([4, 3, 2, 1]);
    expect([...u32le(0xffffffff)]).toEqual([255, 255, 255, 255]);
  });

  it("refuses a value no u32 can name instead of wrapping it", () => {
    expect(() => u32le(-1)).toThrow(RangeError);
    expect(() => u32le(0x100000000)).toThrow(RangeError);
    expect(() => u32le(1.5)).toThrow(RangeError);
    expect(() => u32le(Number.NaN)).toThrow(RangeError);
  });
});
