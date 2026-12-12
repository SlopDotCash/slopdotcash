// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { usdMicro } from "../src/kyber/swap.ts";

describe("Kyber USD micro conversion", () => {
  it("accepts signed exponent notation in provider decimals", () => {
    expect(usdMicro("1e+2")).toBe(100_000_000n);
    expect(usdMicro("2.5e+1")).toBe(25_000_000n);
    expect(usdMicro("1E-7")).toBe(1n);
    expect(usdMicro("1E-7", "down")).toBe(0n);
    expect(usdMicro("0e+999999999")).toBe(0n);
    expect(usdMicro("1e-999999999")).toBe(1n);
    expect(usdMicro("1e-999999999", "down")).toBe(0n);
  });

  it("refuses a huge positive exponent instead of scaling without bound", () => {
    expect(usdMicro("1e+999999999")).toBeUndefined();
    expect(usdMicro("1e+1001")).toBeUndefined();
  });
});
