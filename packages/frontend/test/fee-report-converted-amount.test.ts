// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { convertedAmount } from "../src/screens/admin/feeReport.ts";

describe("converted fee amount", () => {
  it("formats a reviewed stablecoin amount and never throws on an unreadable one", () => {
    const usdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
    expect(convertedAmount("base", usdc, "1500000")).toBe("1.5 USDC");
    expect(convertedAmount("base", usdc, "not-a-number")).toBe(`not-a-number base units of token ${usdc}`);
    expect(convertedAmount("base", usdc, "-5")).toBe(`-5 base units of token ${usdc}`);
    expect(convertedAmount("base", usdc, "1.5")).toBe(`1.5 base units of token ${usdc}`);
  });
});
