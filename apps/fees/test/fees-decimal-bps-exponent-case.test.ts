// spec/fees/conversion.md, "Only a finalized receipt of one of the row's own attempts settles it"
import { describe, expect, it } from "vitest";
import { decimalBps } from "../src/solana/bytes.ts";

describe("decimalBps exponent letter case", () => {
  it("reads an uppercase exponent marker like the lowercase form", () => {
    expect(decimalBps("1e-7")).toBe(1);
    expect(decimalBps("1E-7")).toBe(1);
    expect(decimalBps("2.5E-3")).toBe(25);
    expect(decimalBps("0E-5")).toBe(0);
  });

  it("still refuses a positive exponent and malformed values", () => {
    expect(decimalBps("1E+7")).toBeUndefined();
    expect(decimalBps("1e+7")).toBeUndefined();
    expect(decimalBps("1E")).toBeUndefined();
    expect(decimalBps("E-7")).toBeUndefined();
  });
});
