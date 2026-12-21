// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { type FeeReport, wellFormedReport } from "../src/screens/admin/feeReport.ts";

const routeTarget = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const report = (targetToken: string): FeeReport => ({
  schemaVersion: "1",
  recent: [],
  routes: [{ network: "base", targetToken: routeTarget, status: "usdc" }],
  totals: [{ network: "base", token: "0x1111111111111111111111111111111111111111", targetToken, conversions: 1, amountIn: "100", amountOut: "90" }],
  last24Hours: [],
  buyback: { recent: [], totals: [] },
  claims: { recent: [], totals: [], last24Hours: [] },
});

describe("fee conversion report target", () => {
  it("rejects a total whose target token differs from its network route", () => {
    expect(wellFormedReport(report("0x2222222222222222222222222222222222222222"))).toBe(false);
  });

  it("accepts the route target, in either EVM address case", () => {
    expect(wellFormedReport(report(routeTarget))).toBe(true);
    expect(wellFormedReport(report("0x833589FCd6Edb6E08f4c7C32D4f71b54bdA02913"))).toBe(true);
  });
});
