// spec/fees/feeReport.md, "finalized live totals per token as decimal strings"
import { describe, expect, it } from "vitest";
import { convertedAmount } from "../src/screens/admin/feeReport.ts";
const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
describe("converted amount unreadable", () => {
  it("an amount that is no integer reads as base units, not a throw", () => {
    expect(convertedAmount("base", usdc, "1.5")).toBe(`1.5 base units of token ${usdc}`);
    expect(convertedAmount("base", usdc, "")).toBe(` base units of token ${usdc}`);
  });
  it("a whole amount still converts", () => {
    expect(convertedAmount("base", usdc, "1500000")).toContain("USDC");
  });
});
