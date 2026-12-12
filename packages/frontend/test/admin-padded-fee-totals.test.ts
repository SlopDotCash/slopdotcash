// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { convertedAmount, networkConversions, type FeeReport } from "../src/screens/admin/feeReport.ts";
import { rewardNetwork } from "../src/screens/setup/fields/rewardAsset.ts";

const usdc = rewardNetwork("base")?.stablecoin;

describe("a padded recorded fee total still counts under its network", () => {
  it("matches totals to their route despite padding on either side", () => {
    const report = {
      routes: [{ network: "base", status: "usdc", targetToken: usdc?.address ?? null }],
      totals: [{ network: " base ", token: "0x1111111111111111111111111111111111111111", targetToken: ` ${usdc?.address ?? ""} `, amountIn: "2000000", amountOut: "1500000", conversions: 2 }],
    } as unknown as FeeReport;
    const [network] = networkConversions(report);
    expect(network?.totals).toHaveLength(1);
    expect(network?.none).toBe(false);
    expect(network?.totals[0]?.converted).toContain(usdc?.symbol ?? "USDC");
  });

  it("still refuses a padded token that is not the reviewed stablecoin", () => {
    expect(convertedAmount("base", " 0x0000000000000000000000000000000000000000 ", "1500000")).toBe("1500000 base units of token 0x0000000000000000000000000000000000000000");
  });
});
