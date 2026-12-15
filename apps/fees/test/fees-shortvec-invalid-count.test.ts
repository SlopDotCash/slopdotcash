// spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"
import { describe, expect, it } from "vitest";
import { shortVec } from "../src/solana/bytes.ts";

describe("shortVec count bounds", () => {
  it("encodes an impossible count as zero instead of wrapping it", () => {
    expect([...shortVec(-1)]).toEqual([0]);
    expect([...shortVec(1.5)]).toEqual([0]);
    expect([...shortVec(65536)]).toEqual([0]);
    expect([...shortVec(Number.NaN)]).toEqual([0]);
  });
  it("still encodes whole counts in the compact-u16 range", () => {
    expect([...shortVec(0)]).toEqual([0]);
    expect([...shortVec(127)]).toEqual([127]);
    expect([...shortVec(128)]).toEqual([128, 1]);
    expect([...shortVec(65535)]).toEqual([255, 255, 3]);
  });
});
