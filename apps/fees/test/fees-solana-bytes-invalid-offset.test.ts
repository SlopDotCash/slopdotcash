// spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"
import { describe, expect, it } from "vitest";
import { shortVec, withBytes } from "../src/solana/bytes.ts";

describe("Solana byte helpers on invalid input", () => {
  it("encodes an invalid short-vec length as zero instead of a truncated length", () => {
    expect([...shortVec(0)]).toEqual([0]);
    expect([...shortVec(128)]).toEqual([128, 1]);
    expect([...shortVec(-1)]).toEqual([0]);
    expect([...shortVec(1.5)]).toEqual([0]);
    expect([...shortVec(Number.NaN)]).toEqual([0]);
    expect([...shortVec(4294967296)]).toEqual([0]);
  });

  it("leaves the bytes unchanged instead of throwing on an out-of-range offset", () => {
    const raw = Uint8Array.from([1, 2, 3]);
    expect([...withBytes(raw, Uint8Array.from([9]), 1)]).toEqual([1, 9, 3]);
    expect([...withBytes(raw, Uint8Array.from([9, 9]), 2)]).toEqual([1, 2, 3]);
    expect([...withBytes(raw, Uint8Array.from([9]), -1)]).toEqual([1, 2, 3]);
    expect([...withBytes(raw, Uint8Array.from([9]), 1.5)]).toEqual([1, 2, 3]);
    expect(withBytes(raw, Uint8Array.from([9]), 3)).not.toBe(raw);
  });
});
