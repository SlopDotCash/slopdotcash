// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { convertedAmount } from "../src/screens/admin/feeReport.ts";
import { rewardNetwork } from "../src/screens/setup/fields/rewardAsset.ts";

describe("convertedAmount canonical amount", () => {
  it("never throws or formats a non-canonical amount as the reviewed stablecoin", () => {
    const stablecoin = rewardNetwork("base")!.stablecoin;
    for (const amount of ["1.5", "-5", "001", ""]) {
      expect(convertedAmount("base", stablecoin.address, amount)).toBe(`${amount} base units of token ${stablecoin.address}`);
    }
    expect(convertedAmount("base", stablecoin.address, "1500000")).toContain(stablecoin.symbol);
  });
});
