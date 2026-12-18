// spec/fees/conversion.md, "Each evaluation records one outcome from the pinned order of checks"
import { describe, expect, it } from "vitest";
import { usdMicro } from "../src/kyber/swap.ts";

describe("usdMicro whitespace", () => {
  it("reads a kyber usd amount spelled with surrounding whitespace as the same amount", () => {
    expect(usdMicro("  1.5\n")).toBe(1500000n);
    expect(usdMicro("1.5")).toBe(1500000n);
    expect(usdMicro("   ")).toBeUndefined();
    expect(usdMicro(" 1.2.3 ")).toBeUndefined();
  });
});
