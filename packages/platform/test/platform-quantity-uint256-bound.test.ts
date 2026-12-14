import { describe, expect, it } from "vitest";
import { quantity } from "../src/chain/evmCodec.ts";

describe("platform EVM quantity parsing", () => {
  it("a quantity past the uint256 range is not a quantity", () => {
    expect(quantity(`0x${"f".repeat(65)}`)).toBeUndefined();
    expect(quantity(`0x1${"0".repeat(64)}`)).toBeUndefined();
    expect(quantity(`0x${"f".repeat(64)}`)).toBe((1n << 256n) - 1n);
    expect(quantity("0xff")).toBe(255n);
    expect(quantity("0x0")).toBe(0n);
    expect(quantity("0x00")).toBeUndefined();
    expect(quantity("0xfg")).toBeUndefined();
  });
});
