// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { convertedAmount } from "../src/screens/admin/feeReport.ts";

const baseUsdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

describe("converted fee amount", () => {
  it(`a total that is not a decimal string reads as base units, not as a crash or another number (spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target")`, () => {
    expect(convertedAmount("base", baseUsdc, "1500000")).toBe("1.5 USDC");
    expect(convertedAmount("base", baseUsdc, "0")).toBe("0 USDC");
    expect(convertedAmount("base", baseUsdc, "1.5")).toBe(`1.5 base units of token ${baseUsdc}`);
    expect(convertedAmount("base", baseUsdc, "-5")).toBe(`-5 base units of token ${baseUsdc}`);
    expect(convertedAmount("base", baseUsdc, "")).toBe(` base units of token ${baseUsdc}`);
    expect(convertedAmount("base", baseUsdc, "0x10")).toBe(`0x10 base units of token ${baseUsdc}`);
    expect(convertedAmount("base", baseUsdc, "010")).toBe(`010 base units of token ${baseUsdc}`);
  });
});
