// spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"
import { describe, expect, it } from "vitest";
import { withBytes } from "../src/solana/bytes.ts";

describe("withBytes offset", () => {
  it("leaves the bytes unchanged at an offset outside the array instead of throwing", () => {
    expect([...withBytes(new Uint8Array([1, 2, 3]), new Uint8Array([9, 9]), 2)]).toEqual([1, 2, 3]);
    expect([...withBytes(new Uint8Array([1, 2, 3]), new Uint8Array([9]), -1)]).toEqual([1, 2, 3]);
    expect([...withBytes(new Uint8Array([1, 2, 3]), new Uint8Array([9]), 1.5)]).toEqual([1, 2, 3]);
    expect([...withBytes(new Uint8Array([1, 2, 3]), new Uint8Array([9, 9]), 1)]).toEqual([1, 9, 9]);
  });
});
