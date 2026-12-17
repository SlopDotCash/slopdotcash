// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { impactBps, usdMicro } from "../src/kyber/swap.ts";

describe("usdMicro exponent notation", () => {
  it("reads a positive exponent like the negative one", () => {
    expect(usdMicro("2.5e3")).toBe(2_500_000_000n);
    expect(usdMicro("2.5e+3")).toBe(2_500_000_000n);
    expect(usdMicro(1e21)).toBe(10n ** 27n);
    expect(usdMicro("2.5e-3")).toBe(2_500n);
    expect(usdMicro("0e999")).toBe(0n);
  });

  it("keeps rounding direction at the micro boundary", () => {
    expect(usdMicro("1.5e-6")).toBe(2n);
    expect(usdMicro("1.5e-6", "down")).toBe(1n);
    expect(impactBps("2.5e3", "2.5e3")).toBe(0);
  });

  it("still refuses an exponent no USD amount can carry", () => {
    expect(usdMicro("1e101")).toBeUndefined();
    expect(usdMicro("1e999999999")).toBeUndefined();
    expect(usdMicro("1e")).toBeUndefined();
  });
});
