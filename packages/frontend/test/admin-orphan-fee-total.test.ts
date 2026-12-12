// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { wellFormedReport, type FeeReport } from "../src/screens/admin/feeReport.ts";

const route = { network: "base", status: "usdc", targetToken: "0xabc" };
const total = { network: "base", token: "0xtok", targetToken: "0xabc", amountIn: "1", amountOut: "1", conversions: 1 };

describe("a fee total naming no route is not a well-formed report", () => {
  it("refuses a total whose network has no route, which the report would silently drop", () => {
    const report = { routes: [route], totals: [total, { ...total, network: "atlantis", token: "0xghost" }] } as unknown as FeeReport;
    expect(wellFormedReport(report)).toBe(false);
  });

  it("still accepts totals under a listed route, including beside a not-converted route", () => {
    const report = {
      routes: [route, { network: "robinhood", status: "not_converted", targetToken: null }],
      totals: [total],
    } as unknown as FeeReport;
    expect(wellFormedReport(report)).toBe(true);
  });
});
