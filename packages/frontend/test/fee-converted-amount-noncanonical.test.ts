// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { convertedAmount } from "../src/screens/admin/feeReport.ts";
import { rewardNetwork } from "../src/screens/setup/fields/rewardAsset.ts";

describe("fee conversion converted amount", () => {
  it("formats a canonical amount in the reviewed stablecoin", () => {
    const stablecoin = rewardNetwork("base")?.stablecoin;
    expect(stablecoin).toBeDefined();
    const amount = (15n * 10n ** BigInt((stablecoin?.decimals ?? 1) - 1)).toString();
    expect(convertedAmount("base", stablecoin?.address ?? "", amount)).toBe(`1.5 ${stablecoin?.symbol}`);
  });

  it("shows a non-canonical amount as base units instead of throwing", () => {
    const stablecoin = rewardNetwork("base")?.stablecoin;
    for (const amount of ["1.5", "", "-5", " 100", "1e6"]) {
      expect(convertedAmount("base", stablecoin?.address ?? "", amount)).toBe(`${amount} base units of token ${stablecoin?.address}`);
    }
  });
});
