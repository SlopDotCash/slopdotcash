// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { type FeeReport, networkConversions, wellFormedReport } from "../src/screens/admin/feeReport.ts";

const total = { network: "solana", token: "Token1111111111111111111111111111111111111", targetToken: "Target111111111111111111111111111111111111", conversions: 1, amountIn: "100", amountOut: "90" };

const report = (routes: FeeReport["routes"]): FeeReport => ({
  schemaVersion: "1",
  recent: [],
  routes,
  totals: [total],
  last24Hours: [],
  buyback: { recent: [], totals: [] },
  claims: { recent: [], totals: [], last24Hours: [] },
});

describe("fee conversion report shape", () => {
  it("rejects a total whose network has no route, instead of dropping it from the list", () => {
    const orphan = report([{ network: "base", targetToken: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", status: "usdc" }]);
    expect(networkConversions(orphan).flatMap((network) => network.totals)).toEqual([]);
    expect(wellFormedReport(orphan)).toBe(false);
  });

  it("accepts the same total once its network route is present", () => {
    const routed = report([{ network: "solana", targetToken: total.targetToken, status: "usdc" }]);
    expect(wellFormedReport(routed)).toBe(true);
    expect(networkConversions(routed)[0]?.totals).toHaveLength(1);
  });
});
