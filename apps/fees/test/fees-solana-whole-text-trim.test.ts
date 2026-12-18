// spec/fees/conversion.md, "Native gas is reserved before signing and committed atomically with the signed row"
import { describe, expect, it } from "vitest";
import { decimalBps, wholeText } from "../src/solana/bytes.ts";

describe("wholeText whitespace", () => {
  it("reads a whole amount spelled with surrounding whitespace as the same amount", () => {
    expect(wholeText("  1234500\n")).toBe(1234500n);
    expect(wholeText("1234500")).toBe(1234500n);
    expect(wholeText("   ")).toBeUndefined();
    expect(wholeText(" 0123 ")).toBeUndefined();
    expect(decimalBps(" 0.001\n")).toBe(10);
  });
});
