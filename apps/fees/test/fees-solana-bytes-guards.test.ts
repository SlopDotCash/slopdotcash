// spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"
import { describe, expect, it } from "vitest";
import { shortVec, withBytes } from "../src/solana/bytes.ts";

describe("solana byte helpers refuse values they cannot encode", () => {
  it("encodes a short vector length exactly and refuses a length that is not a whole count", () => {
    expect([...shortVec(0)]).toEqual([0]);
    expect([...shortVec(127)]).toEqual([127]);
    expect([...shortVec(128)]).toEqual([128, 1]);
    expect([...shortVec(300)]).toEqual([172, 2]);
    for (const bad of [-1, 1.5, Number.NaN, 2 ** 32]) expect(shortVec(bad)).toEqual(new Uint8Array(0));
  });

  it("writes bytes inside the buffer and leaves it unchanged for a write that does not fit", () => {
    expect([...withBytes(new Uint8Array([1, 2, 3, 4]), new Uint8Array([9, 9]), 1)]).toEqual([1, 9, 9, 4]);
    const raw = new Uint8Array([1, 2, 3, 4]);
    for (const at of [-1, 1.5, 3, 4]) {
      const out = withBytes(raw, new Uint8Array([9, 9]), at);
      expect([...out]).toEqual([1, 2, 3, 4]);
      expect(out).not.toBe(raw);
    }
  });
});
