// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { type FeeReport, wellFormedReport } from "../src/screens/admin/feeReport.ts";

const report = (routes: FeeReport["routes"], totals: FeeReport["totals"]): FeeReport => ({
  schemaVersion: "1",
  recent: [],
  routes,
  totals,
  last24Hours: [],
  buyback: { recent: [], totals: [] },
  claims: { recent: [], totals: [], last24Hours: [] },
});

const baseRoute = { network: "base", targetToken: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", status: "usdc" } as const;
const baseTotal = {
  network: "base",
  token: "0x4200000000000000000000000000000000000006",
  targetToken: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  conversions: 2,
  amountIn: "100",
  amountOut: "50",
} as const;

describe("wellFormedReport duplicates", () => {
  it("accepts one route per network and one total per token", () => {
    expect(wellFormedReport(report([baseRoute], [baseTotal]))).toBe(true);
    expect(wellFormedReport(report([baseRoute, { network: "robinhood", targetToken: null, status: "not_converted" }], [baseTotal]))).toBe(true);
  });

  it("refuses a network listed twice with contradictory targets", () => {
    expect(wellFormedReport(report([baseRoute, { network: "base", targetToken: null, status: "not_converted" }], [baseTotal]))).toBe(false);
  });

  it("refuses the same token total twice on one network, in any address case", () => {
    expect(wellFormedReport(report([baseRoute], [baseTotal, { ...baseTotal, conversions: 3 }]))).toBe(false);
    expect(wellFormedReport(report([baseRoute], [baseTotal, { ...baseTotal, token: baseTotal.token.toUpperCase().replace("0X", "0x") }]))).toBe(false);
  });
});
