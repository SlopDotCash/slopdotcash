// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { convertedAmount, networkConversions, shortAddress, wellFormedReport } from "../src/screens/admin/feeReport.ts";

const baseUsdc = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";

describe("fee conversion report", () => {
  it("shows a malformed recorded amount instead of throwing", () => {
    expect(convertedAmount("base", baseUsdc, "1.5")).toBe(`1.5 base units of token ${baseUsdc}`);
    expect(convertedAmount("base", baseUsdc, "  ")).toBe(`— base units of token ${baseUsdc}`);
    expect(convertedAmount("base", baseUsdc, "1500000")).toBe("1.5 USDC");
    expect(shortAddress("   ")).toBe("—");
  });

  it("refuses whitespace fields and duplicate routes, and renders a network once", () => {
    const route = { network: "base", status: "usdc", targetToken: baseUsdc };
    const report = { routes: [route, route], totals: [] } as never;
    expect(wellFormedReport(report)).toBe(false);
    expect(wellFormedReport({ routes: [{ network: " ", status: "not_converted", targetToken: null }], totals: [] } as never)).toBe(false);
    expect(networkConversions(report)).toHaveLength(1);
  });
});
