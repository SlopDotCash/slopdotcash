// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { wellFormedReport, type FeeReport } from "../src/screens/admin/feeReport.ts";

const routes = [
  { network: "base", status: "usdc", targetToken: "0xabc" },
  { network: "robinhood", status: "not_converted", targetToken: null },
];
const total = { network: "base", token: "0xtok", targetToken: "0xabc", amountIn: "10", amountOut: "9", conversions: 1 };

describe("a fee total on a not-converted network is not a well-formed report", () => {
  it("refuses a finalized conversion total under a not-converted route", () => {
    const report = { routes, totals: [{ ...total, network: "robinhood", targetToken: "0xdef" }] } as unknown as FeeReport;
    expect(wellFormedReport(report)).toBe(false);
  });

  it("still accepts a total under a usdc route beside a not-converted route", () => {
    const report = { routes, totals: [total] } as unknown as FeeReport;
    expect(wellFormedReport(report)).toBe(true);
  });
});
