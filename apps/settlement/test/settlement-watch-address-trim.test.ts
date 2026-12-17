// spec/settlement/referralWatch.md, "Each public file's bytes, digest, identity, amounts, arithmetic, caps, excluded amounts and wallet pins recompute exactly from its own records"
import { describe, expect, it } from "vitest";
import { addressResult } from "../src/referrals/watchChecks.ts";

describe("addressResult whitespace", () => {
  it("reads an address spelled with surrounding whitespace", () => {
    expect(addressResult(` 0x${"AB".repeat(20)}\n`)).toBe(`0x${"ab".repeat(20)}`);
    expect(addressResult(`0x${"cd".repeat(20)}`)).toBe(`0x${"cd".repeat(20)}`);
  });
  it("still refuses a short, blank, or non-string address", () => {
    expect(addressResult(` 0x${"ab".repeat(19)} `)).toBeUndefined();
    expect(addressResult("   ")).toBeUndefined();
    expect(addressResult(42)).toBeUndefined();
  });
});
