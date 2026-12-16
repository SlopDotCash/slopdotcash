// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { convertedAmount } from "../src/screens/admin/feeReport.ts";

const baseUsdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

describe("fee report converted amount", () => {
  it("shows a canonical reviewed amount in the stablecoin", () => {
    expect(convertedAmount("base", baseUsdc, "3150250000")).toBe("3,150.25 USDC");
  });

  it("shows a malformed amount as base units instead of throwing", () => {
    expect(convertedAmount("base", baseUsdc, "1.5")).toBe(`1.5 base units of token ${baseUsdc}`);
    expect(convertedAmount("base", baseUsdc, "-1")).toBe(`-1 base units of token ${baseUsdc}`);
  });
});
