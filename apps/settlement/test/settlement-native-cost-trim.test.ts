// spec/settlement/money.md, "Contract amounts stay inside the unsigned integer range of their network"
import { describe, expect, it } from "vitest";
import { parseNativeCostLimit } from "../src/kernels/amounts.ts";

describe("parseNativeCostLimit whitespace", () => {
  it("reads a native cost limit spelled with surrounding whitespace", () => {
    expect(parseNativeCostLimit("  12345\n")).toBe(12345n);
    expect(parseNativeCostLimit("   ")).toBeUndefined();
    expect(parseNativeCostLimit(" 0 ")).toBeUndefined();
  });
});
