// spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"
import { describe, expect, it } from "vitest";
import { withBytes } from "../src/solana/bytes.ts";

describe("withBytes offset bounds", () => {
  it("leaves the buffer unchanged for an out-of-range offset", () => {
    expect([...withBytes(Uint8Array.of(1, 2, 3), Uint8Array.of(9), -1)]).toEqual([1, 2, 3]);
    expect([...withBytes(Uint8Array.of(1, 2, 3), Uint8Array.of(9, 9), 2)]).toEqual([1, 2, 3]);
    expect([...withBytes(Uint8Array.of(1, 2, 3), Uint8Array.of(9), 1.5)]).toEqual([1, 2, 3]);
  });
  it("still writes at a whole in-range offset", () => {
    expect([...withBytes(Uint8Array.of(1, 2, 3), Uint8Array.of(9), 2)]).toEqual([1, 2, 9]);
    expect([...withBytes(Uint8Array.of(1, 2, 3), Uint8Array.of(9, 8), 0)]).toEqual([9, 8, 3]);
  });
});
