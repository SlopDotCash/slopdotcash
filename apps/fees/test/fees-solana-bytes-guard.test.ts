// spec/fees/conversion.md, "Only a finalized receipt of one of the row's own attempts settles it"
import { describe, expect, it } from "vitest";
import { shortVec, withBytes } from "../src/solana/bytes.ts";

describe("solana byte helpers", () => {
  it("encodes a short-vec length and splices bytes at an offset", () => {
    expect([...shortVec(0)]).toEqual([0]);
    expect([...shortVec(300)]).toEqual([172, 2]);
    expect([...withBytes(new Uint8Array([1, 2, 3, 4]), new Uint8Array([9, 9]), 1)]).toEqual([1, 9, 9, 4]);
  });

  it("does not wrap an unencodable length or throw on an out-of-range splice", () => {
    expect([...shortVec(-1)]).toEqual([0]);
    expect([...shortVec(1.5)]).toEqual([0]);
    expect([...shortVec(Number.NaN)]).toEqual([0]);
    expect([...shortVec(4294967296)]).toEqual([0]);
    expect([...withBytes(new Uint8Array([1, 2, 3, 4]), new Uint8Array([9, 9]), 3)]).toEqual([1, 2, 3, 4]);
    expect([...withBytes(new Uint8Array([1, 2, 3, 4]), new Uint8Array([9]), -1)]).toEqual([1, 2, 3, 4]);
    expect([...withBytes(new Uint8Array([1, 2, 3, 4]), new Uint8Array([9]), 1.5)]).toEqual([1, 2, 3, 4]);
  });
});
