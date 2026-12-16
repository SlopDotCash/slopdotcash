// spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"
import { describe, expect, it } from "vitest";
import { shortVec } from "../src/solana/bytes.ts";

describe("fees Solana shortVec compact-u16 encoding", () => {
  it('refuses a count no compact-u16 can name instead of encoding another count (spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row")', () => {
    expect([...shortVec(0)]).toEqual([0]);
    expect([...shortVec(127)]).toEqual([127]);
    expect([...shortVec(128)]).toEqual([128, 1]);
    expect([...shortVec(65_535)]).toEqual([255, 255, 3]);
    for (const value of [65_536, 2_097_152, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => shortVec(value)).toThrow(RangeError);
    }
  });
});
