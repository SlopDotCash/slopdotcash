// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { type FeeReport, wellFormedReport } from "../src/screens/admin/feeReport.ts";

function reportWith(routes: FeeReport["routes"], totals: FeeReport["totals"]): FeeReport {
  return {
    schemaVersion: "1",
    recent: [],
    routes,
    totals,
    last24Hours: [],
    buyback: { recent: [], totals: [] },
    claims: { recent: [], totals: [], last24Hours: [] },
  };
}

const route = { network: "base-mainnet", targetToken: "0xabc", status: "usdc" } as const;
const total = { token: "token", targetToken: "0xabc", conversions: 1, amountIn: "10", amountOut: "9" } as const;

describe("wellFormedReport", () => {
  it("accepts a total on a routed network", () => {
    expect(wellFormedReport(reportWith([route], [{ ...total, network: "base-mainnet" }]))).toBe(true);
  });

  it("rejects a total whose network has no route, which the report would silently drop", () => {
    expect(wellFormedReport(reportWith([route], [{ ...total, network: "solana-mainnet" }]))).toBe(false);
    expect(wellFormedReport(reportWith([], [{ ...total, network: "base-mainnet" }]))).toBe(false);
  });
});
