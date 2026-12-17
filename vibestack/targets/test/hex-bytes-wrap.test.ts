import { describe, expect, it } from "vitest";
import { toHexBytes } from "../solidity.ts";

describe("toHexBytes", () => {
  it("encodes valid byte arrays", () => {
    expect(toHexBytes([0, 1, 255])).toBe("0x0001ff");
    expect(toHexBytes("0xab")).toBe("0xab");
  });
  it("rejects out-of-range or non-integer bytes instead of wrapping", () => {
    for (const bad of [[256], [-1], [1.5], [Number.NaN], ["x"], [null]]) {
      expect(() => toHexBytes(bad)).toThrow();
    }
  });
});
