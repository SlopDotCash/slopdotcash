// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { parseBaseUnits } from "../src/kernels/amounts.ts";

describe("parseBaseUnits whitespace", () => {
  it("parses base units spelled with surrounding whitespace", () => {
    expect(parseBaseUnits(" 12345\n")).toBe(12345n);
    expect(parseBaseUnits("12345")).toBe(12345n);
    expect(parseBaseUnits(" 0 ")).toBe(0n);
  });
  it("still refuses non-canonical and over-maximum spellings", () => {
    expect(parseBaseUnits(" 0123 ")).toBeUndefined();
    expect(parseBaseUnits("   ")).toBeUndefined();
    expect(parseBaseUnits(" 100 ", 99n)).toBeUndefined();
  });
});
