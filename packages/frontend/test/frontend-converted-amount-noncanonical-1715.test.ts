// spec/fees/feeReport.md, "The report shows the latest 100 rows, finalized live totals per token as decimal strings, 24-hour state counts and each network's target"
import { describe, expect, it } from "vitest";
import { convertedAmount } from "../src/screens/admin/feeReport.ts";
import { rewardNetwork } from "../src/screens/setup/fields/rewardAsset.ts";
const stablecoin = rewardNetwork("base")?.stablecoin;
describe("converted amount canonical form", () => {
  it("falls back instead of throwing or misreading a non-canonical amount", () => {
    expect(stablecoin).toBeDefined();
    if (stablecoin === undefined) return;
    for (const amount of ["1.5", "abc", "", " 100 ", "0x10", "-5"]) {
      expect(convertedAmount("base", stablecoin.address, amount)).toBe(`${amount} base units of token ${stablecoin.address}`);
    }
  });
  it("still converts an ordinary whole amount as before", () => {
    if (stablecoin === undefined) return;
    const one = `1${"0".repeat(stablecoin.decimals)}`;
    expect(convertedAmount("base", stablecoin.address, one)).toContain(stablecoin.symbol);
    expect(convertedAmount("base", stablecoin.address, "0")).toContain(stablecoin.symbol);
  });
});
