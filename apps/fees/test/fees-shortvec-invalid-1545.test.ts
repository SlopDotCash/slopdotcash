// spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"
import { describe, expect, it } from "vitest";
import { shortVec } from "../src/solana/bytes.ts";

describe("solana shortvec encoding", () => {
  it("keeps ordinary counts unchanged", () => {
    expect([...shortVec(0)]).toEqual([0]);
    expect([...shortVec(1)]).toEqual([1]);
    expect([...shortVec(300)]).toEqual([172, 2]);
    expect([...shortVec(65535)]).toEqual([255, 255, 3]);
  });

  it("bounds counts a compact-u16 cannot carry instead of encoding a wrong length", () => {
    expect([...shortVec(-1)]).toEqual([0]);
    expect([...shortVec(Number.NaN)]).toEqual([0]);
    expect([...shortVec(Number.POSITIVE_INFINITY)]).toEqual([0]);
    expect([...shortVec(1.9)]).toEqual([1]);
    expect([...shortVec(70000)]).toEqual([255, 255, 3]);
  });
});
