// spec/fees/buyback.md, "Story: Bridge the available share through one exact order at a time"
import { describe, expect, it } from "vitest";
import { chainSeed } from "../src/dln/solanaArgs.ts";

describe("chainSeed", () => {
  it("refuses a negative or over-wide chain id instead of wrapping it into another chain's seed", () => {
    expect(chainSeed(0n)).toEqual(new Uint8Array(32));
    expect(chainSeed(1n)[31]).toBe(1);
    expect(() => chainSeed(-1n)).toThrow(RangeError);
    expect(() => chainSeed(1n << 256n)).toThrow(RangeError);
  });
});
