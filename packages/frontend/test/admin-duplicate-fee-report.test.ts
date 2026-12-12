// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { wellFormedReport, type FeeReport } from "../src/screens/admin/feeReport.ts";

const route = { network: "base", status: "usdc", targetToken: "0xabc" };
const total = { network: "base", token: "0xtok", targetToken: "0xabc", amountIn: "1", amountOut: "1", conversions: 1 };

describe("a duplicated fee route or total is not a well-formed report", () => {
  it("refuses a network listed twice, whose totals would render twice", () => {
    expect(wellFormedReport({ routes: [route, route], totals: [total] } as unknown as FeeReport)).toBe(false);
  });

  it("refuses the same network and token totalled twice", () => {
    expect(wellFormedReport({ routes: [route], totals: [total, total] } as unknown as FeeReport)).toBe(false);
  });

  it("still accepts one route per network and one total per network and token", () => {
    const report = {
      routes: [route, { network: "solana", status: "not_converted", targetToken: null }],
      totals: [total, { ...total, token: "0xother" }],
    } as unknown as FeeReport;
    expect(wellFormedReport(report)).toBe(true);
  });
});
