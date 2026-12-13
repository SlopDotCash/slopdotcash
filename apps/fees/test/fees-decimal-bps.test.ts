// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { usdMicro } from "../src/kyber/swap.ts";
import { decimalBps } from "../src/solana/bytes.ts";

describe("decimalBps Jupiter priceImpactPct parsing", () => {
  it("reads a negative price impact as zero bps instead of unknown", () => {
    expect(decimalBps("-0.0001311599520149334")).toBe(0);
    expect(decimalBps("-0.001")).toBe(0);
    expect(decimalBps("-5")).toBe(0);
    expect(decimalBps("-0")).toBe(0);
  });

  it("keeps the ceiling conversion for positive ratios", () => {
    expect(decimalBps("0.001")).toBe(10);
    expect(decimalBps("0.123456")).toBe(1235);
    expect(decimalBps("0.00001")).toBe(1);
    expect(decimalBps("0.02")).toBe(200);
    expect(decimalBps("0.020001")).toBe(201);
    expect(decimalBps("1")).toBe(10_000);
    expect(decimalBps("0")).toBe(0);
  });

  it("accepts negative-exponent notation like the Kyber parser", () => {
    expect(decimalBps("1e-7")).toBe(1);
    expect(decimalBps(1e-7)).toBe(1);
    expect(decimalBps("2.5e-3")).toBe(25);
    expect(decimalBps("1e-999999999")).toBe(1);
    expect(decimalBps("0e-5")).toBe(0);
  });

  it("still refuses malformed values", () => {
    expect(decimalBps("-abc")).toBeUndefined();
    expect(decimalBps("--1")).toBeUndefined();
    expect(decimalBps("-")).toBeUndefined();
    expect(decimalBps("1e+7")).toBeUndefined();
    expect(decimalBps("1.2.3")).toBeUndefined();
    expect(decimalBps("")).toBeUndefined();
    expect(decimalBps(null)).toBeUndefined();
    expect(decimalBps(undefined)).toBeUndefined();
  });
});

describe('usdMicro exponent notation (spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks")', () => {
  it("converts positive-exponent amounts instead of reading them as unknown", () => {
    expect(usdMicro("1.5e3")).toBe(1_500_000_000n);
    expect(usdMicro("2e3")).toBe(2_000_000_000n);
    expect(usdMicro("1.5e-3")).toBe(1_500n);
    expect(usdMicro("12.34")).toBe(12_340_000n);
    expect(usdMicro("1e100000000")).toBeUndefined();
  });
});
