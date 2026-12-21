// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { type FeeReport, networkConversions } from "../src/screens/admin/feeReport.ts";

describe("fee conversion networks", () => {
  it("keeps totals with a route recorded in another case and lists the network once", () => {
    const report = {
      routes: [
        { network: " Base ", targetToken: "0xabc", status: "usdc" },
        { network: "base", targetToken: "0xabc", status: "usdc" },
      ],
      totals: [{ network: "BASE", token: "0xdef", targetToken: "0xabc", conversions: 2, amountIn: "100", amountOut: "90" }],
    } as unknown as FeeReport;
    const networks = networkConversions(report);
    expect(networks).toHaveLength(1);
    expect(networks[0]?.network).toBe("base");
    expect(networks[0]?.name).toBe("Base");
    expect(networks[0]?.totals).toHaveLength(1);
    expect(networks[0]?.none).toBe(false);
  });

  it("still lists an ordinary network with no totals as none", () => {
    const report = { routes: [{ network: "solana", targetToken: "Token111", status: "usdc" }], totals: [] } as unknown as FeeReport;
    expect(networkConversions(report)[0]?.none).toBe(true);
  });
});
