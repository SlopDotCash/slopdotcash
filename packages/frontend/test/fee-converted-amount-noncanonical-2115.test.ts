// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { convertedAmount } from "../src/screens/admin/feeReport.ts";
import { rewardNetwork } from "../src/screens/setup/fields/rewardAsset.ts";

describe("converted fee amount", () => {
  it("shows a non-canonical converted amount as recorded instead of throwing", () => {
    const stablecoin = rewardNetwork("base")?.stablecoin;
    expect(stablecoin).toBeDefined();
    const address = stablecoin?.address ?? "";
    for (const amount of ["1.5", "1e6", "abc"]) {
      expect(convertedAmount("base", address, amount)).toBe(`${amount} base units of token ${address}`);
    }
  });

  it("still formats a canonical converted amount as the stablecoin", () => {
    const stablecoin = rewardNetwork("base")?.stablecoin;
    expect(convertedAmount("base", stablecoin?.address ?? "", "1500000")).toBe(`1.5 ${stablecoin?.symbol}`);
  });
});
