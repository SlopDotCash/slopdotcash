// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { networkConversions, shortAddress, wellFormedReport } from "../src/screens/admin/feeReport.ts";

const report = (padded: boolean) => ({
  routes: [{ network: padded ? " Base " : "base", status: padded ? " USDC " : "usdc", targetToken: padded ? " 0xabc " : "0xabc" }],
  totals: [{ network: padded ? "BASE" : "base", token: padded ? " 0xtoken123456 " : "0xtoken123456", targetToken: padded ? " 0xabc " : "0xabc", conversions: 2, amountIn: padded ? " 100 " : "100", amountOut: padded ? " 90 " : "90" }],
});

describe("fee report recording spelling", () => {
  it("shows a padded report the same as an ordinary one", () => {
    expect(wellFormedReport(report(true) as never)).toBe(true);
    expect(networkConversions(report(true) as never)).toEqual(networkConversions(report(false) as never));
    expect(networkConversions(report(false) as never)[0]?.target).toBe("USDC");
    expect(networkConversions(report(false) as never)[0]?.totals).toHaveLength(1);
    expect(shortAddress(" 0xtoken123456 ")).toBe(shortAddress("0xtoken123456"));
  });

  it("still rejects a route with an unknown status", () => {
    const unknown = report(true);
    unknown.routes[0]!.status = " Bogus ";
    expect(wellFormedReport(unknown as never)).toBe(false);
  });
});
