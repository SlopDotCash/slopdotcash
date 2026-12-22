// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { networkConversions, shortAddress, wellFormedReport } from "../src/screens/admin/feeReport.ts";

const report = {
  routes: [{ network: " base ", status: " USDC ", targetToken: " 0xabc " }],
  totals: [{ network: "base", token: " 0xdef ", targetToken: "0xabc", conversions: 2, amountIn: " 100 ", amountOut: " 90 " }],
} as never;

describe("fee report recording spelling", () => {
  it("shows a padded fee report the same as an ordinary one", () => {
    expect(wellFormedReport(report)).toBe(true);
    const [network] = networkConversions(report);
    expect(network.network).toBe("base");
    expect(network.target).toBe("USDC");
    expect(network.totals).toHaveLength(1);
    expect(network.none).toBe(false);
    expect(shortAddress(" 0x1234567890abcdef ")).toBe(shortAddress("0x1234567890abcdef"));
  });

  it("still shows an ordinary fee report as before", () => {
    expect(wellFormedReport({ routes: [{ network: "base", status: "not_converted", targetToken: null }], totals: [] } as never)).toBe(true);
    expect(wellFormedReport({ routes: [{ network: "  ", status: "usdc", targetToken: "0xabc" }], totals: [] } as never)).toBe(false);
    expect(shortAddress("0xabc")).toBe("0xabc");
  });
});
