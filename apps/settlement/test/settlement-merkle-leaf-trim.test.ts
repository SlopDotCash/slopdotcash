// spec/settlement/referralPublication.md, "The next immutable filed tree supplies every root entry"
import { describe, expect, it } from "vitest";
import { leafHash } from "../src/referrals/merkle.ts";

describe("leafHash whitespace", () => {
  it("reads a leaf address spelled with surrounding whitespace as the same leaf", () => {
    const address = "0x0000000000000000000000000000000000000001";
    expect(leafHash({ address: `  ${address}\n`, cumulativeBase: 7n })).toBe(leafHash({ address, cumulativeBase: 7n }));
    expect(() => leafHash({ address: " 0x123 ", cumulativeBase: 7n })).toThrow(TypeError);
  });
});
