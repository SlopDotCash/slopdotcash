// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { wellFormedReport, type FeeReport } from "../src/screens/admin/feeReport.ts";

const total = {
  network: "base-mainnet",
  token: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  targetToken: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913",
  amountIn: "100",
  amountOut: "99",
  conversions: 1,
};

const report = (routes: FeeReport["routes"]): FeeReport =>
  ({ routes, totals: [total] }) as unknown as FeeReport;

describe("wellFormedReport route coverage", () => {
  it("refuses totals for a network with no route", () => {
    expect(wellFormedReport(report([]))).toBe(false);
    expect(wellFormedReport(report([{ network: "solana-mainnet", status: "not_converted", targetToken: null } as FeeReport["routes"][number]]))).toBe(false);
  });

  it("accepts totals covered by a route", () => {
    expect(
      wellFormedReport(
        report([{ network: "base-mainnet", status: "usdc", targetToken: total.targetToken } as FeeReport["routes"][number]]),
      ),
    ).toBe(true);
  });
});
