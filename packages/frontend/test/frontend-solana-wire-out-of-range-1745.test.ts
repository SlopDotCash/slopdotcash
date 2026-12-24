import { describe, expect, it } from "vitest";
import { matchesAt, sameBetween, zeroBetween } from "../src/wallets/core/solanaWire.ts";

describe("a wire comparison window past the end", () => {
  it("refuses ranges neither side actually has", () => {
    expect(sameBetween(Uint8Array.from([1]), Uint8Array.from([1]), 0, 5)).toBe(false);
    expect(zeroBetween(Uint8Array.from([0]), 0, 3)).toBe(false);
    expect(matchesAt(Uint8Array.from([1, 2]), 1, Uint8Array.from([2, 3]), 0)).toBe(false);
    expect(sameBetween(Uint8Array.from([1]), Uint8Array.from([1]), -1, 1)).toBe(false);
  });
  it("still matches ordinary in-range windows", () => {
    expect(sameBetween(Uint8Array.from([1, 2]), Uint8Array.from([1, 2]), 0, 2)).toBe(true);
    expect(sameBetween(Uint8Array.from([1, 2]), Uint8Array.from([1, 3]), 0, 2)).toBe(false);
    expect(zeroBetween(Uint8Array.from([0, 0]), 0, 2)).toBe(true);
    expect(matchesAt(Uint8Array.from([1, 2, 3]), 1, Uint8Array.from([2, 3]), 0)).toBe(true);
  });
});
