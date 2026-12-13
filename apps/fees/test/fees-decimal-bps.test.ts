// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { decimalBps, jsonText, shortVec, withBytes } from "../src/solana/bytes.ts";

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

describe("solana byte helpers invalid input", () => {
  it("shortVec refuses values it cannot encode instead of wrapping them", () => {
    expect([...shortVec(0)]).toEqual([0]);
    expect([...shortVec(300)]).toEqual([172, 2]);
    expect(shortVec(-1)).toEqual(new Uint8Array(0));
    expect(shortVec(1.5)).toEqual(new Uint8Array(0));
    expect(shortVec(2 ** 32)).toEqual(new Uint8Array(0));
    expect(shortVec(Number.NaN)).toEqual(new Uint8Array(0));
  });

  it("withBytes leaves the copy unchanged for an out-of-range offset instead of throwing", () => {
    expect(withBytes(new Uint8Array(4), Uint8Array.of(9, 9), 1)).toEqual(Uint8Array.of(0, 9, 9, 0));
    expect(withBytes(new Uint8Array(4), Uint8Array.of(9, 9), -1)).toEqual(new Uint8Array(4));
    expect(withBytes(new Uint8Array(4), Uint8Array.of(9, 9), 3)).toEqual(new Uint8Array(4));
    expect(withBytes(new Uint8Array(4), Uint8Array.of(9, 9), 1.5)).toEqual(new Uint8Array(4));
  });

  it("jsonText falls back to null for values JSON cannot represent instead of throwing", () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(jsonText({ a: 1 })).toBe('{"a":1}');
    expect(jsonText(1n)).toBe("null");
    expect(jsonText(circular)).toBe("null");
  });
});
