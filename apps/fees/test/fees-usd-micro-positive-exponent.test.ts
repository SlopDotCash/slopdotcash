// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { impactBps, usdMicro } from "../src/kyber/swap.ts";

describe("usdMicro positive-exponent notation", () => {
  it("reads a USD amount in positive-exponent notation at its value", () => {
    expect(usdMicro("1e6")).toBe(1_000_000_000_000n);
    expect(usdMicro("1.5e3")).toBe(1_500_000_000n);
    expect(usdMicro("2E+2")).toBe(200_000_000n);
    expect(usdMicro(1e21)).toBe(10n ** 27n);
    expect(impactBps("1e3", "9e2")).toBe(1000);
  });

  it("keeps plain and negative-exponent amounts as before", () => {
    expect(usdMicro("1.5")).toBe(1_500_000n);
    expect(usdMicro("1e-7")).toBe(1n);
    expect(usdMicro("1e-7", "down")).toBe(0n);
    expect(usdMicro("0e5")).toBe(0n);
  });

  it("still refuses malformed values", () => {
    expect(usdMicro("1e")).toBeUndefined();
    expect(usdMicro("e6")).toBeUndefined();
    expect(usdMicro("-1e6")).toBeUndefined();
    expect(usdMicro("1e10001")).toBeUndefined();
    expect(usdMicro(null)).toBeUndefined();
  });
});
