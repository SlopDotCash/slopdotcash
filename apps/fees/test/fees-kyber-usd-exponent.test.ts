// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { usdMicro } from "../src/kyber/swap.ts";

describe("kyber usd exponent", () => {
  it("prices a dollar value in scientific notation", () => {
    expect(usdMicro("1e2")).toBe(100_000_000n);
    expect(usdMicro("1.5e3")).toBe(1_500_000_000n);
    expect(usdMicro("2.5e-3")).toBe(2_500n);
    expect(usdMicro(1e21)).toBe(10n ** 27n);
  });
  it("still prices plain and small values", () => {
    expect(usdMicro("1.25")).toBe(1_250_000n);
    expect(usdMicro("0.0000001")).toBe(1n);
    expect(usdMicro("0.0000001", "down")).toBe(0n);
    expect(usdMicro("1e999")).toBeUndefined();
  });
});
