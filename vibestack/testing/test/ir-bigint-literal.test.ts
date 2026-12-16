import { describe, expect, it } from "vitest";
import { decodeIrBigInts, encodeIrBigInts } from "../../units.ts";

describe("encodeIrBigInts / decodeIrBigInts", () => {
  it("a literal bigint marker in typed IR is not a bigint", () => {
    const literal = { "#vb_bigint": "123" };
    expect(decodeIrBigInts(encodeIrBigInts(literal))).toEqual(literal);
    expect(decodeIrBigInts(encodeIrBigInts({ n: 123n }))).toEqual({ n: 123n });
    expect(decodeIrBigInts(encodeIrBigInts([{ "#vb_literal": ["a", 1] }]))).toEqual([{ "#vb_literal": ["a", 1] }]);
  });
});
