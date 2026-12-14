// spec/backend/wallets.md, "Registration appends an immutable successor or returns the current registry row"
import { describe, expect, it } from "vitest";
import { isStrictPointEncoding, sameBytes, wordAt } from "../src/wallets/verify.ts";

describe("wallet byte words", () => {
  it("reads a little-endian word and compares a byte span", () => {
    expect(wordAt(new Uint8Array([1, 2, 3, 4]), 0)).toBe(67305985);
    expect(sameBytes(new Uint8Array([0, 0, 1]), 0, 2, 0)).toBe(true);
    expect(isStrictPointEncoding(new Uint8Array(32))).toBe(false);
  });

  it("refuses a fractional, non-finite or out-of-range index instead of reading NaN", () => {
    expect(wordAt(new Uint8Array([1, 2, 3, 4]), 0.5)).toBe(-1);
    expect(wordAt(new Uint8Array([1, 2, 3, 4]), Number.NaN)).toBe(-1);
    expect(wordAt(new Uint8Array([1, 2, 3, 4]), 1)).toBe(-1);
    expect(sameBytes(new Uint8Array([0, 0]), 0.5, 2, 0)).toBe(false);
    expect(sameBytes(new Uint8Array([0, 0]), 2, 1, 0)).toBe(false);
    expect(sameBytes(new Uint8Array([0, 0]), 0, 3, 0)).toBe(false);
  });
});
