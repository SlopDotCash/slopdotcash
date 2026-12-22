// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { networkConversions } from "../src/screens/admin/feeReport.ts";

const report = (network: string, status: string, totalNetwork: string) => ({
  routes: [{ network, status, targetToken: "0xtarget" }],
  totals: [{ network: totalNetwork, token: "0xtoken", targetToken: "0xtarget", amountIn: "100", amountOut: "100", conversions: 2 }],
}) as never;

describe("fee conversion network recording spelling", () => {
  it("gathers padded or capitalised totals under their network, the same as ordinary ones", () => {
    expect(networkConversions(report(" Base ", " USDC ", "BASE"))).toEqual(networkConversions(report("base", "usdc", "base")));
    expect(networkConversions(report("base", "usdc", "base"))[0]?.totals).toHaveLength(1);
    expect(networkConversions(report("base", "usdc", "base"))[0]?.target).toBe("USDC");
  });

  it("still gathers a total for a different network nowhere here", () => {
    expect(networkConversions(report("base", "usdc", " solana "))[0]?.totals).toEqual([]);
    expect(networkConversions(report("base", "usdc", "solana"))[0]?.none).toBe(true);
  });
});
