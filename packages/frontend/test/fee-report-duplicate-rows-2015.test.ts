import { describe, expect, it } from "vitest";
import { type FeeReport, wellFormedReport } from "../src/screens/admin/feeReport.ts";

const route = { network: "base", status: "usdc", targetToken: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913" } as const;
const total = {
  network: "base",
  token: "0x1111111111111111111111111111111111111111",
  targetToken: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  conversions: 2,
  amountIn: "100",
  amountOut: "99",
} as const;

const reportOf = (routes: FeeReport["routes"], totals: FeeReport["totals"]): FeeReport => ({
  schemaVersion: "1",
  recent: [],
  routes,
  totals,
  last24Hours: [],
  buyback: { recent: [], totals: [] },
  claims: { recent: [], totals: [], last24Hours: [] },
});

describe("wellFormedReport duplicates", () => {
  it("accepts one route and one total per network and token", () => {
    expect(wellFormedReport(reportOf([route], [total]))).toBe(true);
  });

  it("refuses a repeated route network or a repeated total", () => {
    expect(wellFormedReport(reportOf([route, route], [total]))).toBe(false);
    expect(wellFormedReport(reportOf([route], [total, total]))).toBe(false);
  });
});
